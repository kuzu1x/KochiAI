"""FastAPI bridge for the web prototype — the coaching engine's HTTP layer.

The browser never calls this service directly. Next.js proxies chat requests here,
keeping Riot and LLM credentials server-side.

Run from the engine/ directory:
    uvicorn api:app --reload --port 8000

Routes (contract: ARCHITECTURE.md §9.1):
    GET  /health          -> liveness
    GET  /matches         -> list cached digests (pick a game to re-coach)
    POST /coach           -> initial diagnosis for one game
    POST /coach/ask       -> follow-up Q&A with conversation history (multi-turn)
    POST /coach/analyze   -> pull a real ranked game by Riot ID, then coach
"""
from pathlib import Path
from typing import Any, Literal

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from coaching_service import (
    CoachingError,
    analyze_riot_game,
    coach_reply,
    list_cached_matches,
    load_cached_digest,
)
from demo_digest import DEMO_DIGEST

load_dotenv(encoding="utf-8")

FIXTURES_DIR = Path(__file__).parent / "fixtures"

app = FastAPI(title="Kochi Engine API", version="0.1.0")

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


class AskRequest(CoachRequest):
    history: list[Turn] = Field(default_factory=list)


class AnalyzeRequest(BaseModel):
    game_name: str = Field(..., min_length=1)
    tag_line: str = Field(..., min_length=1)
    platform: str | None = None
    index: int = Field(0, ge=0, le=19)   # 0 = most recent ranked game
    message: str = Field("", max_length=4000)


class CoachResponse(BaseModel):
    reply: str
    source: Literal["llm", "local_fallback"]
    match_id: str | None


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


def _coach(digest: dict[str, Any], history: list[Turn], message: str) -> CoachResponse:
    turns = [{"role": t.role, "content": t.content} for t in history]
    try:
        reply, source = coach_reply(digest, turns, message)
    except CoachingError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return CoachResponse(reply=reply, source=source, match_id=digest.get("match_id"))


# ── routes ────────────────────────────────────────────────────────────────────

@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/matches")
def matches() -> dict[str, list[dict]]:
    """List cached digests so a tester can re-coach any pulled game by match_id."""
    return {"matches": list_cached_matches()}


@app.post("/coach", response_model=CoachResponse)
def coach(request: CoachRequest) -> CoachResponse:
    """Initial diagnosis for one game."""
    digest = _require_digest(request.match_id, request.digest, request.use_demo_digest)
    return _coach(digest, [], request.message)


@app.post("/coach/ask", response_model=CoachResponse)
def coach_ask(request: AskRequest) -> CoachResponse:
    """Follow-up Q&A on a game, with conversation history for multi-turn context."""
    digest = _require_digest(request.match_id, request.digest, request.use_demo_digest)
    return _coach(digest, request.history, request.message)


@app.post("/coach/analyze", response_model=CoachResponse)
def coach_analyze(request: AnalyzeRequest) -> CoachResponse:
    """Pull a real ranked game by Riot ID, build its digest (cached), and coach over it.

    index 0 = most recent ranked game. Digests are cached and never re-fetched.
    """
    try:
        digest = analyze_riot_game(
            request.game_name, request.tag_line, request.platform, request.index
        )
    except CoachingError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except ValueError as exc:        # bad platform / missing Riot key
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:          # noqa: BLE001 — Riot HTTP errors, network, etc.
        raise HTTPException(status_code=502, detail=f"Riot pull failed: {exc}") from exc
    return _coach(digest, [], request.message)
