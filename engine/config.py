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
