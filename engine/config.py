import os
from dotenv import load_dotenv

load_dotenv(encoding="utf-8")

# The Riot API key — server-side only, never committed.
RIOT_API_KEY: str = os.environ["RIOT_API_KEY"]

# Platform / server code, e.g. na1, la2, euw1, kr.
RIOT_PLATFORM: str = os.getenv("RIOT_PLATFORM", "na1")

# The player's Riot ID components (gameName#tagLine).
SUMMONER_GAME_NAME: str = os.environ["SUMMONER_GAME_NAME"]
SUMMONER_TAG_LINE: str = os.environ["SUMMONER_TAG_LINE"]
