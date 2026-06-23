"""
Match Digest extractor — converts raw Riot API JSON into the structured
coaching input defined in ARCHITECTURE.md §6.1.

Schema version: 1.0
"""
import math
from collections import Counter
from datetime import datetime, timezone

DIGEST_SCHEMA_VERSION = "1.0"
BENCHMARK_MINUTES = [5, 10, 15, 20, 25]

# A death within this many seconds of a kill is flagged "post-kill overextension."
POST_KILL_DEATH_WINDOW_S = 15

# Approximate nexus positions in Riot map coordinates (units).
_BLUE_NEXUS = (583, 583)      # team 100 home
_RED_NEXUS  = (14233, 14233)  # team 200 home
_MAP_CENTER = (7500, 7500)

DRAGON_TYPES = {
    "WATER_DRAGON", "FIRE_DRAGON", "AIR_DRAGON", "EARTH_DRAGON",
    "HEXTECH_DRAGON", "CHEMTECH_DRAGON", "ELDER_DRAGON",
}


# ── helpers ──────────────────────────────────────────────────────────────────

def _dist(ax: int, ay: int, bx: int, by: int) -> float:
    return math.sqrt((ax - bx) ** 2 + (ay - by) ** 2)


def _classify_zone(x: int, y: int, team_side: int) -> str:
    """Classify a map position relative to the player's home side.

    Zones: own_base | own_half | river | enemy_half | enemy_base
    """
    own_nexus   = _BLUE_NEXUS if team_side == 100 else _RED_NEXUS
    enemy_nexus = _RED_NEXUS  if team_side == 100 else _BLUE_NEXUS

    d_own   = _dist(x, y, *own_nexus)
    d_enemy = _dist(x, y, *enemy_nexus)
    d_ctr   = _dist(x, y, *_MAP_CENTER)

    if d_enemy < 3000:
        return "enemy_base"
    if d_own < 3000:
        return "own_base"
    if d_ctr < 2000:
        return "river"
    return "enemy_half" if d_enemy < d_own else "own_half"


# ── extraction sub-functions ──────────────────────────────────────────────────

def _box_score(player: dict, duration_s: int) -> dict:
    cs      = player["totalMinionsKilled"] + player["neutralMinionsKilled"]
    dur_min = duration_s / 60
    deaths  = player["deaths"]

    return {
        "kills":                player["kills"],
        "deaths":               deaths,
        "assists":              player["assists"],
        "kda":                  round((player["kills"] + player["assists"]) / max(deaths, 1), 2),
        "cs_total":             cs,
        "cs_per_min":           round(cs / dur_min, 1),
        "gold_earned":          player["goldEarned"],
        "gold_per_min":         round(player["goldEarned"] / dur_min, 0),
        "damage_to_champions":  player["totalDamageDealtToChampions"],
        "vision_score":         player["visionScore"],
        "wards_placed":         player["wardsPlaced"],
        "control_wards_bought": player.get("detectorWardsPlaced", 0),
        "wards_killed":         player["wardsKilled"],
        "time_dead_s":          player["totalTimeSpentDead"],
        "time_dead_pct":        round(player["totalTimeSpentDead"] / duration_s * 100, 1),
        "solo_kills":           player.get("challenges", {}).get("soloKills", 0),
        "first_blood_kill":     player.get("firstBloodKill", False),
    }


def _benchmarks(frames: list, pid: int) -> dict:
    out = {}
    for minute in BENCHMARK_MINUTES:
        if minute >= len(frames):
            break
        pf = frames[minute]["participantFrames"][str(pid)]
        cs = pf["minionsKilled"] + pf["jungleMinionsKilled"]
        out[str(minute)] = {
            "cs":          cs,
            "cs_rate":     round(cs / minute, 1),
            "total_gold":  pf["totalGold"],
            "level":       pf["level"],
        }
    return out


def _find_lane_opponent(participants: list, player: dict) -> dict | None:
    role = player.get("teamPosition", "")
    if not role:
        return None
    return next(
        (p for p in participants
         if p.get("teamPosition") == role and p["teamId"] != player["teamId"]),
        None,
    )


def _lane_diff(frames: list, pid: int, opp: dict | None) -> dict | None:
    if opp is None:
        return None
    opp_pid = opp["participantId"]
    diffs: dict = {}
    for minute in [10, 15, 20]:
        if minute >= len(frames):
            break
        me  = frames[minute]["participantFrames"][str(pid)]
        them = frames[minute]["participantFrames"][str(opp_pid)]
        my_cs  = me["minionsKilled"]   + me["jungleMinionsKilled"]
        opp_cs = them["minionsKilled"] + them["jungleMinionsKilled"]
        diffs[str(minute)] = {
            "cs_diff":    my_cs - opp_cs,
            "gold_diff":  me["totalGold"] - them["totalGold"],
            "level_diff": me["level"] - them["level"],
        }
    return {"opponent_champion": opp["championName"], "diffs": diffs}


def _death_log(frames: list, pid: int, team_side: int, id_to_champ: dict) -> list:
    log: list = []
    last_kill_ts: int | None = None   # timestamp (s) of Juan's most recent kill
    kill_streak: int = 0
    deaths_to: Counter = Counter()

    for frame in frames:
        for ev in frame.get("events", []):
            if ev["type"] != "CHAMPION_KILL":
                continue

            if ev.get("killerId") == pid:
                last_kill_ts = ev["timestamp"] // 1000
                kill_streak += 1

            elif ev.get("victimId") == pid:
                ts          = ev["timestamp"] // 1000
                killer_id   = ev.get("killerId", 0)
                killer_champ = id_to_champ.get(killer_id, "Environment")
                assists     = [id_to_champ.get(a, "?") for a in ev.get("assistingParticipantIds", [])]
                pos         = ev.get("position", {"x": 0, "y": 0})
                zone        = _classify_zone(pos["x"], pos["y"], team_side)
                deaths_to[killer_champ] += 1

                secs_after_kill: int | None = None
                if last_kill_ts is not None and (ts - last_kill_ts) <= POST_KILL_DEATH_WINDOW_S:
                    secs_after_kill = ts - last_kill_ts

                log.append({
                    "timestamp_s":               ts,
                    "minute":                    f"{ts // 60}:{ts % 60:02d}",
                    "killer_champion":           killer_champ,
                    "killer_participant_id":     killer_id,
                    "assist_champions":          assists,
                    "position":                  {"x": pos["x"], "y": pos["y"]},
                    "zone":                      zone,
                    "seconds_after_own_kill":    secs_after_kill,
                    "kill_streak_going_in":      kill_streak,
                    "deaths_to_killer_by_now":   deaths_to[killer_champ],
                })
                kill_streak  = 0
                last_kill_ts = None

    return log


def _kill_log(frames: list, pid: int, team_side: int, id_to_champ: dict) -> list:
    log: list = []
    for frame in frames:
        for ev in frame.get("events", []):
            if ev["type"] == "CHAMPION_KILL" and ev.get("killerId") == pid:
                ts  = ev["timestamp"] // 1000
                pos = ev.get("position", {"x": 0, "y": 0})
                log.append({
                    "timestamp_s":    ts,
                    "minute":         f"{ts // 60}:{ts % 60:02d}",
                    "victim_champion": id_to_champ.get(ev.get("victimId"), "?"),
                    "assist_count":   len(ev.get("assistingParticipantIds", [])),
                    "position":       {"x": pos["x"], "y": pos["y"]},
                    "zone":           _classify_zone(pos["x"], pos["y"], team_side),
                })
    return log


def _objectives(frames: list, pid: int, match: dict) -> dict:
    player    = next(p for p in match["info"]["participants"] if p["participantId"] == pid)
    team_data = next(t for t in match["info"]["teams"] if t["teamId"] == player["teamId"])

    drags = 0
    barons = 0
    for frame in frames:
        for ev in frame.get("events", []):
            if ev["type"] != "ELITE_MONSTER_KILL":
                continue
            involved = [ev.get("killerId")] + ev.get("assistingParticipantIds", [])
            if pid not in involved:
                continue
            mt = ev.get("monsterType", "")
            if mt == "BARON_NASHOR":
                barons += 1
            elif mt in DRAGON_TYPES:
                drags += 1

    return {
        "first_blood_kill":       player.get("firstBloodKill", False),
        "dragons_participated":   drags,
        "barons_participated":    barons,
        "towers_participated":    player.get("turretTakedowns", 0),
        "inhibitors_participated": player.get("inhibitorTakedowns", 0),
        "team_dragons":           team_data["objectives"]["dragon"]["kills"],
        "team_barons":            team_data["objectives"]["baron"]["kills"],
    }


def _patterns(deaths: list, kills: list) -> dict:
    # Post-kill deaths: died within POST_KILL_DEATH_WINDOW_S of a kill.
    post_kill = [
        {
            "minute":           d["minute"],
            "seconds_after_kill": d["seconds_after_own_kill"],
            "killer":           d["killer_champion"],
            "streak_lost":      d["kill_streak_going_in"],
        }
        for d in deaths if d["seconds_after_own_kill"] is not None
    ]

    # Deaths by zone
    by_zone: dict = dict(Counter(d["zone"] for d in deaths))

    # Repeat killer (champion who killed the player most)
    killer_counts: Counter = Counter(d["killer_champion"] for d in deaths)
    top_pair = killer_counts.most_common(1)[0] if killer_counts else None

    repeat_killer = None
    if top_pair:
        kname, kcount = top_pair
        adapted = False
        if kcount >= 3:
            # Did deaths by this killer slow down in the second half of the game?
            killer_deaths = [d for d in deaths if d["killer_champion"] == kname]
            mid_ts = (deaths[0]["timestamp_s"] + deaths[-1]["timestamp_s"]) / 2
            first_half  = sum(1 for d in killer_deaths if d["timestamp_s"] <= mid_ts)
            second_half = sum(1 for d in killer_deaths if d["timestamp_s"] >  mid_ts)
            adapted = second_half < first_half
        repeat_killer = {"champion": kname, "count": kcount, "adapted": adapted}

    # Max kill streak before a death
    max_streak = max((d["kill_streak_going_in"] for d in deaths), default=0)

    enemy_deaths = by_zone.get("enemy_half", 0) + by_zone.get("enemy_base", 0)
    enemy_pct    = round(enemy_deaths / max(len(deaths), 1) * 100)

    return {
        "post_kill_deaths": {
            "count":  len(post_kill),
            "events": post_kill,
        },
        "deaths_by_zone":                   by_zone,
        "repeat_killer":                    repeat_killer,
        "max_kill_streak_before_death":     max_streak,
        "deaths_in_enemy_territory_pct":    enemy_pct,
    }


# ── public API ────────────────────────────────────────────────────────────────

def extract_digest(match: dict, timeline: dict, puuid: str) -> dict:
    """Convert raw Riot API match + timeline JSON into a Match Digest.

    Schema: DIGEST_SCHEMA_VERSION. See ARCHITECTURE.md §6.1.
    """
    participants = match["info"]["participants"]
    player       = next(p for p in participants if p["puuid"] == puuid)
    pid          = player["participantId"]
    team_side    = player["teamId"]
    duration_s   = match["info"]["gameDuration"]
    frames       = timeline["info"]["frames"]
    id_to_champ  = {p["participantId"]: p["championName"] for p in participants}

    lane_opp = _find_lane_opponent(participants, player)
    deaths   = _death_log(frames, pid, team_side, id_to_champ)
    kills    = _kill_log(frames, pid, team_side, id_to_champ)

    return {
        "digest_schema_version": DIGEST_SCHEMA_VERSION,
        "match_id":              match["metadata"]["matchId"],
        "puuid":                 puuid,
        "extracted_at":          datetime.now(timezone.utc).isoformat(),
        "player": {
            "champion": player["championName"],
            "role":     player["teamPosition"],
            "team_side": team_side,
            "win":       player["win"],
        },
        "game": {
            "duration_s": duration_s,
            "queue_id":   match["info"]["queueId"],
            "patch":      match["info"]["gameVersion"],
        },
        "box_score":  _box_score(player, duration_s),
        "benchmarks": _benchmarks(frames, pid),
        "lane_diff":  _lane_diff(frames, pid, lane_opp),
        "death_log":  deaths,
        "kill_log":   kills,
        "objectives": _objectives(frames, pid, match),
        "patterns":   _patterns(deaths, kills),
    }
