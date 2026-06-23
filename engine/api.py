"""FastAPI bridge for the web prototype.

The browser never calls this service directly. Next.js proxies chat requests here,
keeping Riot and LLM credentials server-side.
"""

from pathlib import Path
from typing import Any, Literal
import json
import os

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from coach import run_session
from demo_digest import DEMO_DIGEST
from local_coach import generate_local_coach_response

load_dotenv(encoding="utf-8")

FIXTURES_DIR = Path(__file__).parent / "fixtures"

app = FastAPI(title="Kochi Engine API", version="0.1.0")


class CoachRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    match_id: str | None = None
    digest: dict[str, Any] | None = None
    use_demo_digest: bool = True


class CoachResponse(BaseModel):
    reply: str
    source: Literal["llm", "local_fallback"]
    match_id: str | None


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/coach", response_model=CoachResponse)
def coach(request: CoachRequest) -> CoachResponse:
    digest = _resolve_digest(request)
    llm = _build_llm()

    if llm is None:
        return CoachResponse(
            reply=generate_local_coach_response(digest, request.message),
            source="local_fallback",
            match_id=digest.get("match_id"),
        )

    try:
        return CoachResponse(
            reply=run_session(digest, llm, user_question=request.message),
            source="llm",
            match_id=digest.get("match_id"),
        )
    except Exception:
        return CoachResponse(
            reply=generate_local_coach_response(digest, request.message),
            source="local_fallback",
            match_id=digest.get("match_id"),
        )


def _resolve_digest(request: CoachRequest) -> dict[str, Any]:
    if request.digest is not None:
        return request.digest

    if request.match_id:
        digest_path = FIXTURES_DIR / f"{request.match_id}_digest.json"
        if not digest_path.exists():
            raise HTTPException(status_code=404, detail=f"Digest not found for {request.match_id}.")
        with open(digest_path, encoding="utf-8") as file:
            return json.load(file)

    if request.use_demo_digest:
        return DEMO_DIGEST

    raise HTTPException(status_code=400, detail="Provide digest, match_id, or enable use_demo_digest.")


def _build_llm() -> Any | None:
    if os.getenv("COACH_DISABLE_LLM", "").strip() == "1":
        return None

    provider = os.getenv("COACH_PROVIDER", "claude").strip().lower()
    model = os.getenv("COACH_MODEL", "").strip()

    if provider == "gemini":
        api_key = os.getenv("GEMINI_API_KEY", "")
        if not api_key:
            return None
        from providers.gemini_provider import GeminiProvider

        return GeminiProvider(api_key=api_key, model=model or "gemini-2.0-flash")

    api_key = os.getenv("ANTHROPIC_API_KEY", "")
    if not api_key:
        return None
    from providers.claude_provider import ClaudeProvider

    return ClaudeProvider(api_key=api_key, model=model or "claude-sonnet-4-6")
