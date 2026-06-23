#!/usr/bin/env python3
"""
Task 1 — Riot pull.

Resolves your Riot ID ->PUUID, grabs your most recent ranked game,
fetches the match summary + timeline, and saves both as JSON fixtures.
These fixtures are the raw material for Task 2 (the Match Digest).

Usage (from the engine/ directory):
    cp .env.example .env    # fill in RIOT_API_KEY, RIOT_PLATFORM, etc.
    python scripts/pull_game.py
"""
import json
import sys
from pathlib import Path

# Add engine/ to sys.path so we can import riot_service and config directly.
sys.path.insert(0, str(Path(__file__).parent.parent))

import config
from riot_service import RiotService


FIXTURES_DIR = Path(__file__).parent.parent / "fixtures"


def main() -> None:
    FIXTURES_DIR.mkdir(exist_ok=True)

    svc = RiotService(api_key=config.RIOT_API_KEY, platform=config.RIOT_PLATFORM)
    game_name = config.SUMMONER_GAME_NAME
    tag_line = config.SUMMONER_TAG_LINE

    print(f"\n[1/4] Resolving {game_name}#{tag_line} -> PUUID ...")
    puuid = svc.get_puuid(game_name, tag_line)
    print(f"      PUUID: {puuid[:12]}...{puuid[-6:]}")

    print("\n[2/4] Fetching most recent ranked match ID ...")
    match_ids = svc.get_ranked_match_ids(puuid, count=1)
    if not match_ids:
        print("      No ranked games found. Have you played a ranked solo/duo game?")
        sys.exit(1)
    match_id = match_ids[0]
    print(f"      Match ID: {match_id}")

    print("\n[3/4] Fetching match summary ...")
    match_data = svc.get_match(match_id)
    match_path = FIXTURES_DIR / f"{match_id}_match.json"
    match_path.write_text(json.dumps(match_data, indent=2), encoding="utf-8")
    print(f"      Saved ->fixtures/{match_id}_match.json")

    print("\n[4/4] Fetching timeline ...")
    timeline_data = svc.get_timeline(match_id)
    timeline_path = FIXTURES_DIR / f"{match_id}_timeline.json"
    timeline_path.write_text(json.dumps(timeline_data, indent=2), encoding="utf-8")
    print(f"      Saved ->fixtures/{match_id}_timeline.json")

    # ── sanity print ──────────────────────────────────────────────────────────
    info = match_data.get("info", {})
    participants = info.get("participants", [])
    player = next((p for p in participants if p.get("puuid") == puuid), None)

    game_dur = info.get("gameDuration", 0)
    frames = timeline_data.get("info", {}).get("frames", [])

    print("\n--- Pull complete -------------------------------------------")
    print(f"  Match ID   : {match_id}")
    print(f"  Duration   : {game_dur // 60}m {game_dur % 60}s")
    print(f"  Queue      : {info.get('queueId', '?')} (420 = ranked solo/duo)")
    if player:
        result = "WIN" if player.get("win") else "LOSS"
        kda = f"{player.get('kills',0)}/{player.get('deaths',0)}/{player.get('assists',0)}"
        cs = player.get("totalMinionsKilled", 0) + player.get("neutralMinionsKilled", 0)
        cs_per_min = round(cs / (game_dur / 60), 1) if game_dur else 0
        print(f"  Champion   : {player.get('championName', '?')}")
        print(f"  Role       : {player.get('teamPosition', '?')}")
        print(f"  Result     : {result}")
        print(f"  KDA        : {kda}")
        print(f"  CS         : {cs} ({cs_per_min}/min)")
        print(f"  Gold earned: {player.get('goldEarned', '?')}")
    print(f"  TL frames  : {len(frames)} (roughly {len(frames)}m of data)")
    print("-------------------------------------------------------------")
    print("\nTask 1 done. Ready for Task 2 - Match Digest.\n")


if __name__ == "__main__":
    main()
