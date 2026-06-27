"""
Coaching service — the logic layer behind the HTTP API.

Responsibilities:
  - pick the LLM provider from env (or decide to use the local fallback),
  - resolve which Match Digest to coach over (explicit / cached / demo),
  - run the coach and report whether the answer came from the LLM or the fallback,
  - analyze a real game by Riot ID (pull -> digest -> cache), reusing the cache.

The FastAPI handlers in api.py stay thin and just translate HTTP <-> these calls.
"""
import json
import os
from pathlib import Path

import config
import quota
from coach import run_conversation, DEFAULT_DIAGNOSTIC_REQUEST
from local_coach import generate_local_coach_response
from digest_extractor import extract_digest
from llm_provider import LLMProvider

FIXTURES_DIR = Path(__file__).parent / "fixtures"

# Truthy env values for boolean flags.
_TRUTHY = {"1", "true", "yes", "on"}


def _is_truthy(name: str) -> bool:
    return os.getenv(name, "").strip().lower() in _TRUTHY


# ── provider selection ────────────────────────────────────────────────────────

# Dev-mode shorthands so a tester can flip models per request (haiku vs sonnet A/B).
# Full model IDs pass through unchanged.
_MODEL_ALIASES = {
    "haiku":  "claude-haiku-4-5-20251001",
    "sonnet": "claude-sonnet-4-6",
    "flash":  "gemini-2.0-flash",
}


def resolve_model(model_override: str | None) -> str | None:
    """Map a dev model shorthand ('haiku'/'sonnet'/'flash') to a full model id.

    Unknown strings pass through (lets a tester pin any exact model id). None = use
    the env default. This is a DEV affordance — in production the model is chosen
    server-side by tier/plan, never from the browser (see tickets/web-002).
    """
    if not model_override:
        return None
    key = model_override.strip().lower()
    return _MODEL_ALIASES.get(key, model_override.strip())


def select_provider(model_override: str | None = None) -> tuple[LLMProvider | None, str | None]:
    """Choose the LLM provider from env, or (None, None) to use the local fallback.

    Precedence:
      1. COACH_DISABLE_LLM=1            -> local fallback (UI smoke tests)
      2. model_override (per request)   -> that exact model, routed by family
      3. COACH_PROVIDER=claude|gemini   -> that provider (if its key is set)
      4. auto: Anthropic key -> Claude; else Gemini key -> Gemini; else fallback
    """
    if _is_truthy("COACH_DISABLE_LLM"):
        return None, None

    anthropic_key = os.getenv("ANTHROPIC_API_KEY", "")
    gemini_key = os.getenv("GEMINI_API_KEY", "")
    preferred = os.getenv("COACH_PROVIDER", "").strip().lower()

    def make_claude(model: str | None = None) -> tuple[LLMProvider, str] | None:
        if not anthropic_key:
            return None
        from providers.claude_provider import ClaudeProvider
        m = model or os.getenv("COACH_MODEL", "claude-sonnet-4-6")
        return ClaudeProvider(anthropic_key, m), f"claude:{m}"

    def make_gemini(model: str | None = None) -> tuple[LLMProvider, str] | None:
        if not gemini_key:
            return None
        from providers.gemini_provider import GeminiProvider
        m = model or os.getenv("GEMINI_MODEL", "gemini-2.0-flash")
        return GeminiProvider(gemini_key, m), f"gemini:{m}"

    # Per-request model override (dev mode): route by family, fall through if its key is absent.
    override = resolve_model(model_override)
    if override:
        built = make_gemini(override) if override.startswith("gemini") else make_claude(override)
        if built is not None:
            return built

    if preferred == "claude":
        built = make_claude()
    elif preferred == "gemini":
        built = make_gemini()
    else:
        built = make_claude() or make_gemini()

    if built is None:
        return None, None
    provider, name = built
    return provider, name


# ── digest resolution ─────────────────────────────────────────────────────────

def load_cached_digest(match_id: str) -> dict | None:
    """Return a previously extracted digest from the fixtures cache, or None."""
    if not match_id:
        return None
    path = FIXTURES_DIR / f"{match_id}_digest.json"
    if not path.exists():
        return None
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def list_cached_matches() -> list[dict]:
    """Summaries of every cached digest — lets a tester pick a game to re-coach."""
    out: list[dict] = []
    for path in sorted(FIXTURES_DIR.glob("*_digest.json")):
        try:
            with open(path, encoding="utf-8") as f:
                d = json.load(f)
        except (json.JSONDecodeError, OSError):
            continue
        p = d.get("player", {})
        bs = d.get("box_score", {})
        out.append({
            "match_id": d.get("match_id"),
            "champion": p.get("champion"),
            "role": p.get("role"),
            "win": p.get("win"),
            "kda": f"{bs.get('kills')}/{bs.get('deaths')}/{bs.get('assists')}",
        })
    return out


# ── coaching ──────────────────────────────────────────────────────────────────

class CoachingError(RuntimeError):
    """Raised when a configured LLM provider fails (surfaced as HTTP 502)."""


def resolve_is_owner(digest: dict) -> bool:
    """Is this digest one of the OWNER's own games, or a scouted lookup?

    Owner = the PUUID in OWNER_PUUID (the beta stand-in for per-user auth). Unset =
    treat every game as the owner's own (today's behavior — nothing breaks).
    """
    owner = config.OWNER_PUUID
    if not owner:
        return True
    return digest.get("puuid", "") == owner


def resolve_tier(override: int | None = None) -> int:
    """Coaching depth tier: explicit request override wins, else COACH_TIER (default 1)."""
    if override in (1, 2):
        return override
    return 2 if config.COACH_TIER.strip() == "2" else 1


def coach_reply(
    digest: dict,
    history: list[dict],
    message: str,
    *,
    is_owner: bool | None = None,
    tier: int | None = None,
    model: str | None = None,
) -> tuple[str, str, str | None]:
    """Run the coach. Returns (reply, source, model) where source is 'llm' | 'local_fallback'
    and model is the provider:model string used ('claude:...' / 'gemini:...'), or None for
    the fallback — so dev mode can show which model produced the reply.

    ``is_owner`` / ``tier`` are resolved from config when not passed (owner vs. scouted
    addressing; free vs. paid depth). ``model`` is a per-request override for the dev A/B
    (e.g. 'haiku' / 'sonnet'); omit to use the env default.

    If a provider is configured we use it (errors surface as CoachingError, not a
    silent fallback — a tester evaluating the model needs to see real failures).
    If no provider is configured (or COACH_DISABLE_LLM), we use the deterministic
    local fallback so the UI stays testable.
    """
    owner = resolve_is_owner(digest) if is_owner is None else is_owner
    depth = resolve_tier(tier)

    provider, name = select_provider(model)

    if provider is None:
        question = (message or DEFAULT_DIAGNOSTIC_REQUEST).strip()
        return generate_local_coach_response(digest, question), "local_fallback", None

    try:
        reply = run_conversation(
            digest, history, message, provider, is_owner=owner, tier=depth
        )
    except Exception as exc:  # noqa: BLE001 — surface provider failures to the caller
        raise CoachingError(f"LLM provider '{name}' failed: {exc}") from exc
    return reply, "llm", name


# ── real-game analysis (Riot ID -> digest, cached) ────────────────────────────

def analyze_riot_game(
    game_name: str,
    tag_line: str,
    platform: str | None = None,
    index: int = 0,
) -> dict:
    """Pull a real ranked game by Riot ID, build its digest, and cache it.

    Reuses the cache: a match we've already processed is never re-fetched
    (ARCHITECTURE.md §5 / §10.2). Returns the Match Digest.
    """
    from riot_service import RiotService  # local import keeps Riot deps off the hot path

    svc = RiotService(api_key=config.RIOT_API_KEY, platform=platform or config.RIOT_PLATFORM)
    puuid = svc.get_puuid(game_name, tag_line)

    match_ids = svc.get_ranked_match_ids(puuid, count=index + 1)
    if not match_ids:
        raise CoachingError(f"No ranked games found for {game_name}#{tag_line}.")
    if index >= len(match_ids):
        raise CoachingError(
            f"Only {len(match_ids)} ranked game(s) available; index {index} out of range."
        )
    match_id = match_ids[index]

    cached = load_cached_digest(match_id)
    if cached is not None:
        return cached  # cache hit = no Riot pull, so it doesn't spend the match-pull cap

    # A real pull from Riot — gate it on the daily match-pull cap (raises QuotaExceeded).
    quota.assert_under_limit(puuid, quota.MATCH)
    match = svc.get_match(match_id)
    timeline = svc.get_timeline(match_id)
    digest = extract_digest(match, timeline, puuid)
    quota.record(puuid, quota.MATCH)

    FIXTURES_DIR.mkdir(exist_ok=True)
    (FIXTURES_DIR / f"{match_id}_digest.json").write_text(
        json.dumps(digest, indent=2), encoding="utf-8"
    )
    return digest
