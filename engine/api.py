"""FastAPI bridge for the web prototype — the coaching engine's HTTP layer.

The browser never calls this service directly. Next.js proxies chat requests here,
keeping Riot and LLM credentials server-side.

Run from the engine/ directory:
    uvicorn api:app --reload --port 8000

Routes (contract: ARCHITECTURE.md §9.1):
    GET  /health          -> liveness
    GET  /matches         -> list cached digests (pick a game to re-coach)
    GET  /conversations/{id} -> retrieve a persisted conversation for DevMode review
    POST /coach           -> initial diagnosis for one game
    POST /coach/ask       -> follow-up Q&A with conversation history (multi-turn)
    POST /coach/analyze   -> pull a real ranked game by Riot ID, then coach
"""
import datetime as dt
import logging
from pathlib import Path
from typing import Any, Literal

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Path as PathParam
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

import quota
from coaching_service import (
    CoachingError,
    analyze_riot_game,
    coach_reply,
    list_cached_matches,
    load_cached_digest,
)
from demo_digest import DEMO_DIGEST
from db import repository as repo
from db.models import Conversation
from db.session import SessionLocal, init_db

load_dotenv(encoding="utf-8")

logger = logging.getLogger("kochi.api")

FIXTURES_DIR = Path(__file__).parent / "fixtures"

app = FastAPI(title="Kochi Engine API", version="0.1.0")

# Create tables on startup if they don't exist (SQLite local / Postgres prod).
# Guarded so a DB misconfig never prevents the engine from serving coaching.
try:
    init_db()
except Exception as exc:  # noqa: BLE001
    logger.warning("init_db failed (persistence disabled this run): %s", exc)

# Dev convenience only: lets a browser-based API explorer hit the engine on
# localhost. In production the browser never calls the engine (Next.js proxies
# server-side), so this stays scoped to the local Next dev origin.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── schemas ───────────────────────────────────────────────────────────────────

class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=8000)


class CoachRequest(BaseModel):
    # Optional so "just review this game" works; the web always sends a message.
    message: str = Field("", max_length=4000)
    match_id: str | None = None
    digest: dict[str, Any] | None = None
    use_demo_digest: bool = True
    # When provided, the engine loads this conversation's history from the DB
    # (server-side memory) instead of relying on client-sent history.
    conversation_id: int | None = None
    # Coaching depth: 1 = free (one leak, focused), 2 = paid (deeper + teammate
    # context). Omit to use the engine default (COACH_TIER). Lets a tester flip depth.
    tier: int | None = None
    # DEV-mode model override for the haiku/sonnet A/B ('haiku' | 'sonnet' | 'flash' |
    # full model id). Omit to use the engine default (COACH_MODEL). Production picks the
    # model server-side by plan, never from the browser (tickets/web-002).
    model: str | None = None


class AskRequest(CoachRequest):
    history: list[Turn] = Field(default_factory=list)


class AnalyzeRequest(BaseModel):
    game_name: str = Field(..., min_length=1)
    tag_line: str = Field(..., min_length=1)
    platform: str | None = None
    index: int = Field(0, ge=0, le=19)   # 0 = most recent ranked game
    message: str = Field("", max_length=4000)
    conversation_id: int | None = None
    tier: int | None = None
    model: str | None = None
    model: str | None = None


class CoachResponse(BaseModel):
    reply: str
    source: Literal["llm", "local_fallback"]
    match_id: str | None
    conversation_id: int | None = None   # thread this back to continue the conversation
    model: str | None = None             # which provider:model produced this (dev visibility)


class ConversationTurnResponse(BaseModel):
    id: int
    role: Literal["user", "assistant"]
    content: str
    created_at: dt.datetime


class ConversationResponse(BaseModel):
    id: int
    puuid: str
    match_id: str | None
    created_at: dt.datetime
    messages: list[ConversationTurnResponse]


# ── helpers ───────────────────────────────────────────────────────────────────

def _require_digest(
    match_id: str | None,
    digest: dict[str, Any] | None,
    use_demo_digest: bool,
) -> dict[str, Any]:
    """Resolve the digest to coach over, or raise the right HTTP error.

    Order (ARCHITECTURE.md §9.1): explicit digest -> cached match_id -> demo.
    A match_id that was asked for but isn't cached is a 404, not a silent
    swap to the demo game.
    """
    if digest is not None:
        return digest

    if match_id:
        cached = load_cached_digest(match_id)
        if cached is None:
            raise HTTPException(status_code=404, detail=f"Digest not found for {match_id}.")
        return cached

    if use_demo_digest:
        return DEMO_DIGEST

    raise HTTPException(
        status_code=400,
        detail="Provide digest, match_id, or enable use_demo_digest.",
    )


def _load_server_history(conversation_id: int | None) -> list[dict]:
    """Read a conversation's prior turns from the DB (best-effort)."""
    if conversation_id is None:
        return []
    try:
        with SessionLocal() as s:
            return repo.get_history(s, conversation_id)
    except Exception as exc:  # noqa: BLE001 — persistence is never on the critical path
        logger.warning("history load failed for conversation %s: %s", conversation_id, exc)
        return []


def _persist(
    digest: dict[str, Any],
    conversation_id: int | None,
    message: str,
    reply: str,
) -> int | None:
    """Write through the player, the digest, and this turn. Returns the conversation id.

    Best-effort: any failure is logged and swallowed so coaching still succeeds.
    """
    puuid = digest.get("puuid", "")
    try:
        with SessionLocal() as s:
            if puuid:
                repo.upsert_player(s, puuid)
            repo.save_digest(s, digest)

            convo = s.get(Conversation, conversation_id) if conversation_id else None
            if convo is None and puuid:
                convo = repo.start_conversation(s, puuid, digest.get("match_id"))

            cid = None
            if convo is not None:
                repo.add_message(s, convo.id, "user", message or "Review this game.")
                repo.add_message(s, convo.id, "assistant", reply)
                cid = convo.id
            s.commit()
            return cid
    except Exception as exc:  # noqa: BLE001
        logger.warning("persistence failed: %s", exc)
        return conversation_id


def _coach(
    digest: dict[str, Any],
    history: list[Turn],
    message: str,
    conversation_id: int | None = None,
    tier: int | None = None,
    model: str | None = None,
) -> CoachResponse:
    # Daily question cap (the spend gate) — checked before we spend any tokens.
    puuid = digest.get("puuid", "")
    try:
        quota.assert_under_limit(puuid, quota.QUESTION)
    except quota.QuotaExceeded as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc

    # Server-side memory wins; fall back to client-sent history (current web layer).
    server_history = _load_server_history(conversation_id)
    turns = server_history or [{"role": t.role, "content": t.content} for t in history]

    try:
        reply, source, used_model = coach_reply(digest, turns, message, tier=tier, model=model)
    except CoachingError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    quota.record(puuid, quota.QUESTION)
    cid = _persist(digest, conversation_id, message, reply)
    return CoachResponse(
        reply=reply, source=source, match_id=digest.get("match_id"),
        conversation_id=cid, model=used_model,
    )


# ── routes ────────────────────────────────────────────────────────────────────

@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/matches")
def matches() -> dict[str, list[dict]]:
    """List cached digests so a tester can re-coach any pulled game by match_id."""
    return {"matches": list_cached_matches()}


@app.get("/conversations/{conversation_id}", response_model=ConversationResponse)
def get_conversation(
    conversation_id: int = PathParam(..., ge=1),
) -> ConversationResponse:
    """Return one persisted conversation by id for DevMode review."""
    try:
        with SessionLocal() as s:
            convo = repo.get_conversation(s, conversation_id)
            if convo is None:
                raise HTTPException(
                    status_code=404,
                    detail=f"Conversation {conversation_id} was not found.",
                )

            return ConversationResponse(
                id=convo.id,
                puuid=convo.puuid,
                match_id=convo.match_id,
                created_at=convo.created_at,
                messages=[
                    ConversationTurnResponse(
                        id=message.id,
                        role=message.role,
                        content=message.content,
                        created_at=message.created_at,
                    )
                    for message in convo.messages
                ],
            )
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        logger.warning("conversation %s load failed: %s", conversation_id, exc)
        raise HTTPException(status_code=503, detail="Conversation store unavailable.") from exc


@app.post("/coach", response_model=CoachResponse)
def coach(request: CoachRequest) -> CoachResponse:
    """Initial diagnosis for one game. Returns a conversation_id to continue the thread."""
    digest = _require_digest(request.match_id, request.digest, request.use_demo_digest)
    return _coach(digest, [], request.message, request.conversation_id, request.tier, request.model)


@app.post("/coach/ask", response_model=CoachResponse)
def coach_ask(request: AskRequest) -> CoachResponse:
    """Follow-up Q&A on a game. Pass conversation_id for server-side memory, or history."""
    digest = _require_digest(request.match_id, request.digest, request.use_demo_digest)
    return _coach(
        digest, request.history, request.message,
        request.conversation_id, request.tier, request.model,
    )


@app.post("/coach/analyze", response_model=CoachResponse)
def coach_analyze(request: AnalyzeRequest) -> CoachResponse:
    """Pull a real ranked game by Riot ID, build its digest (cached), and coach over it.

    index 0 = most recent ranked game. Digests are cached and never re-fetched.
    """
    try:
        digest = analyze_riot_game(
            request.game_name, request.tag_line, request.platform, request.index
        )
    except quota.QuotaExceeded as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except CoachingError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except ValueError as exc:        # bad platform / missing Riot key
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:          # noqa: BLE001 — Riot HTTP errors, network, etc.
        raise HTTPException(status_code=502, detail=f"Riot pull failed: {exc}") from exc
    return _coach(digest, [], request.message, request.conversation_id, request.tier, request.model)
