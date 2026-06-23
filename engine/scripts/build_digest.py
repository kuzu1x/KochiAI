#!/usr/bin/env python3
"""
Task 2 — Build Match Digest.

Loads raw fixtures and runs the digest extractor.
Saves digest JSON and prints a human-readable coaching brief.

Usage (from engine/ directory):
    python scripts/build_digest.py             # latest fixture
    python scripts/build_digest.py LA1_1727862621
"""
import json
import sys
import unicodedata
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from dotenv import load_dotenv
load_dotenv(encoding="utf-8")
import config
from digest_extractor import extract_digest

FIXTURES_DIR = Path(__file__).parent.parent / "fixtures"


def main() -> None:
    match_id = sys.argv[1] if len(sys.argv) > 1 else _latest_match_id()

    match_path    = FIXTURES_DIR / f"{match_id}_match.json"
    timeline_path = FIXTURES_DIR / f"{match_id}_timeline.json"

    if not match_path.exists() or not timeline_path.exists():
        print(f"Fixtures not found for {match_id}. Run pull_game.py first.")
        sys.exit(1)

    # Resolve PUUID (live if not cached, to keep script self-contained)
    puuid = _resolve_puuid(match_path)
    if not puuid:
        print("Could not resolve PUUID from fixture or config.")
        sys.exit(1)

    print(f"Building digest for {match_id} ...")

    with open(match_path,    encoding="utf-8") as f:
        match = json.load(f)
    with open(timeline_path, encoding="utf-8") as f:
        timeline = json.load(f)

    digest = extract_digest(match, timeline, puuid)

    out_path = FIXTURES_DIR / f"{match_id}_digest.json"
    out_path.write_text(json.dumps(digest, indent=2), encoding="utf-8")
    print(f"Saved -> {out_path.name}\n")

    _print_brief(digest)


def _latest_match_id() -> str:
    files = sorted(FIXTURES_DIR.glob("*_match.json"))
    if not files:
        print("No fixtures found. Run scripts/pull_game.py first.")
        sys.exit(1)
    return files[-1].stem.replace("_match", "")


def _norm(s: str) -> str:
    """ASCII-fold a string for accent-insensitive comparison."""
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii").lower()


def _resolve_puuid(match_path: Path) -> str | None:
    """Find PUUID by matching gameName + tagLine from config against match participants.

    Uses accent-insensitive comparison so 'Alvarez' matches 'Alvarez'.
    """
    with open(match_path, encoding="utf-8") as f:
        match = json.load(f)
    game_name = _norm(config.SUMMONER_GAME_NAME)
    tag_line  = _norm(config.SUMMONER_TAG_LINE)
    for p in match["info"]["participants"]:
        if (_norm(p.get("riotIdGameName", "")) == game_name
                and _norm(p.get("riotIdTagline", "")) == tag_line):
            return p["puuid"]
    for p in match["info"]["participants"]:
        if _norm(p.get("riotIdGameName", "")) == game_name:
            return p["puuid"]
    return None


# ── coaching brief printer ────────────────────────────────────────────────────

def _print_brief(d: dict) -> None:
    p       = d["player"]
    bs      = d["box_score"]
    pat     = d["patterns"]
    ld      = d.get("lane_diff")

    sep  = "-" * 58
    sep2 = "=" * 58

    print(sep2)
    print(f"  MATCH DIGEST  v{d['digest_schema_version']}")
    print(sep2)
    result = "WIN" if p["win"] else "LOSS"
    print(f"  {p['champion']} {p['role']}  |  {result}  |  patch {d['game']['patch']}")
    print(f"  {bs['kills']}/{bs['deaths']}/{bs['assists']}  KDA {bs['kda']}")
    print(f"  CS {bs['cs_total']} ({bs['cs_per_min']}/min)  |  Gold {bs['gold_earned']:,}")
    print(f"  Dead {bs['time_dead_s']}s  ({bs['time_dead_pct']}% of game)")
    print()

    print("  CS BENCHMARKS")
    print(f"  {'Min':>3}  {'CS':>4}  {'Rate':>6}  {'Gold':>7}  {'Lvl':>4}")
    for minute, bm in d["benchmarks"].items():
        print(f"  {minute:>3}  {bm['cs']:>4}  {bm['cs_rate']:>5.1f}/m  {bm['total_gold']:>7,}  {bm['level']:>4}")

    if ld:
        print()
        print(f"  LANE vs {ld['opponent_champion']}")
        print(f"  {'Min':>3}  {'CS':>6}  {'Gold':>8}  {'Lvl':>5}")
        for minute, diff in ld["diffs"].items():
            cs_s  = f"{'+' if diff['cs_diff'] >= 0 else ''}{diff['cs_diff']}"
            g_s   = f"{'+' if diff['gold_diff'] >= 0 else ''}{diff['gold_diff']}"
            lv_s  = f"{'+' if diff['level_diff'] >= 0 else ''}{diff['level_diff']}"
            print(f"  {minute:>3}  {cs_s:>6}  {g_s:>8}  {lv_s:>5}")

    print()
    print("  DEATHS BY ZONE")
    for zone, count in sorted(pat["deaths_by_zone"].items()):
        bar = "#" * count
        print(f"  {zone:<14} {count}  {bar}")

    rk = pat.get("repeat_killer")
    if rk:
        adapted = "adapted" if rk["adapted"] else "NO ADAPTATION"
        print()
        print(f"  REPEAT KILLER:  {rk['champion']} x{rk['count']}  [{adapted}]")

    pkd = pat["post_kill_deaths"]
    if pkd["count"]:
        print()
        print(f"  POST-KILL DEATHS  ({pkd['count']} total)")
        for ev in pkd["events"]:
            streak = f" (had {ev['streak_lost']}-kill streak)" if ev["streak_lost"] > 0 else ""
            print(f"  {ev['minute']:>5}  died {ev['seconds_after_kill']:>2}s after kill  by {ev['killer']}{streak}")

    print()
    print(f"  {pat['deaths_in_enemy_territory_pct']}% of deaths in enemy territory")
    print(f"  Max kill streak before dying: {pat['max_kill_streak_before_death']}")
    print(sep2)
    print("  Task 2 done. Ready for Task 3 - coaching loop.")
    print(sep2)


if __name__ == "__main__":
    main()
