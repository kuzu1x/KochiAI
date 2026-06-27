import os
from dotenv import load_dotenv

load_dotenv(encoding="utf-8")

# Import-safe: these use getenv so importing config never crashes when a key is
# absent (the API must start in LLM-only or local-fallback mode without a Riot key).
# Code paths that actually need a value validate it at call time — e.g. RiotService
# raises a clear error if the key is empty.

# The Riot API key — server-side only, never committed.
RIOT_API_KEY: str = os.getenv("RIOT_API_KEY", "")

# Platform / server code, e.g. na1, la2, euw1, kr.
RIOT_PLATFORM: str = os.getenv("RIOT_PLATFORM", "na1")

# The player's Riot ID components (gameName#tagLine).
SUMMONER_GAME_NAME: str = os.getenv("SUMMONER_GAME_NAME", "")
SUMMONER_TAG_LINE: str = os.getenv("SUMMONER_TAG_LINE", "")

# Database. Defaults to a local SQLite file (engine/kochi.db); set to a Postgres URL
# in production. The db/ layer reads this directly — exposed here for discoverability.
DATABASE_URL: str = os.getenv("DATABASE_URL", "")

# The owner's PUUID — "me," the account whose games are MY games. Games for this
# PUUID are coached in the second person ("you") and build the owner's profile;
# any other looked-up account is treated as SCOUTED (third person, doesn't pollute
# the owner's history). Unset = every game is treated as the owner's own (today's
# behavior). This is a beta stand-in for real per-user auth (M2) — once login lands,
# "owner" becomes the logged-in user, not a single env value.
OWNER_PUUID: str = os.getenv("OWNER_PUUID", "")

# Default coaching depth tier: "1" = free (one leak, focused), "2" = paid (deeper,
# sub-leaks + teammate/relationship context when present). Per-request override wins.
COACH_TIER: str = os.getenv("COACH_TIER", "1")

# Per-player daily usage caps (the launch spend cap + Riot rate-limit valve). A player
# over a cap gets a friendly HTTP 429. Set COACH_QUOTA_DISABLED=1 to turn the gate off.
QUOTA_MATCHES_PER_DAY: int = int(os.getenv("QUOTA_MATCHES_PER_DAY", "5"))
QUOTA_QUESTIONS_PER_DAY: int = int(os.getenv("QUOTA_QUESTIONS_PER_DAY", "25"))


def require(name: str) -> str:
    """Fetch an env var, raising a clear error if it's missing/empty.

    Use in script paths that genuinely cannot proceed without the value.
    """
    value = os.getenv(name, "")
    if not value:
        raise RuntimeError(
            f"{name} is not set. Add it to engine/.env (see engine/.env.example)."
        )
    return value
