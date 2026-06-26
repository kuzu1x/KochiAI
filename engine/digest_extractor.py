"""
Match Digest extractor — converts raw Riot API JSON into the structured
coaching input defined in ARCHITECTURE.md §6.1.

Schema version: 1.0
"""
import math
from collections import Counter
from datetime import datetime, timezone

DIGEST_SCHEMA_VERSION = "1.2"
BENCHMARK_MINUTES = [5, 10, 15, 20, 25]
ROLE_ORDER = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"]

# Jungler is "near you" if within this many map-units in an early-game frame.
_JUNGLER_PROXIMITY = 2800

# A death within this many seconds of a kill is flagged "post-kill overextension."
POST_KILL_DEATH_WINDOW_S = 15

# Approximate nexus positions in Riot map coordinates (units).
_BLUE_NEXUS = (583, 583)      # team 100 home (bottom-left)
_RED_NEXUS  = (14233, 14233)  # team 200 home (top-right)
_MAP_MAX    = 14870           # Summoner's Rift extent (coords run ~0..14870)

# Zone tuning (normalized 0..1 of the map extent unless noted).
_BASE_RADIUS  = 2800          # raw map-units from a nexus that counts as "in base"
_MID_HALF_W   = 0.10          # half-width of the mid-lane corridor (|x-y| diagonal)
_RIVER_HALF_W = 0.10          # half-width of the river channel (|x+y-1| anti-diagonal)
_RIVER_REACH  = 0.45          # how far from center along the river still counts as river
_LANE_EDGE_W  = 0.16          # how close to the map edge counts as a side lane

DRAGON_TYPES = {
    "WATER_DRAGON", "FIRE_DRAGON", "AIR_DRAGON", "EARTH_DRAGON",
    "HEXTECH_DRAGON", "CHEMTECH_DRAGON", "ELDER_DRAGON",
}


# ── helpers ──────────────────────────────────────────────────────────────────

def _dist(ax: int, ay: int, bx: int, by: int) -> float:
    return math.sqrt((ax - bx) ** 2 + (ay - by) ** 2)


def _in_enemy_territory(x: int, y: int, team_side: int) -> bool:
    """True if the position is closer to the enemy nexus than to the player's own."""
    own_nexus   = _BLUE_NEXUS if team_side == 100 else _RED_NEXUS
    enemy_nexus = _RED_NEXUS  if team_side == 100 else _BLUE_NEXUS
    return _dist(x, y, *enemy_nexus) < _dist(x, y, *own_nexus)


def _classify_zone(x: int, y: int, team_side: int) -> str:
    """Classify a map position into a recognizable region, relative to home side.

    Zones: own_base | enemy_base | top_lane | mid_lane | bot_lane | river |
           own_jungle | enemy_jungle

    Lane-aware (schema 1.1). Summoner's Rift is read off two diagonals: mid lane runs
    the main diagonal (y≈x, blue→red nexus); the river runs the anti-diagonal through
    the center (baron pit ↔ dragon pit). The old classifier was radial-only and called
    every central point "river" — it could not tell mid lane from the river, which is
    exactly the bug this fixes. See ARCHITECTURE.md §6.1.
    """
    own_nexus   = _BLUE_NEXUS if team_side == 100 else _RED_NEXUS
    enemy_nexus = _RED_NEXUS  if team_side == 100 else _BLUE_NEXUS

    if _dist(x, y, *enemy_nexus) < _BASE_RADIUS:
        return "enemy_base"
    if _dist(x, y, *own_nexus) < _BASE_RADIUS:
        return "own_base"

    nx, ny = x / _MAP_MAX, y / _MAP_MAX
    u = nx - ny          # main-diagonal (mid) offset: 0 on the mid line
    v = nx + ny - 1.0    # anti-diagonal (river) offset: 0 on the river line

    # River: hugging the anti-diagonal AND within the central reach (not the far corners).
    if abs(v) < _RIVER_HALF_W and abs(u) < _RIVER_REACH:
        return "river"
    # Mid lane: hugging the main diagonal, outside the river crossing.
    if abs(u) < _MID_HALF_W:
        return "mid_lane"
    # Side lanes hug the map edges (bot = bottom/right; top = left/top).
    if u > 0 and (ny < _LANE_EDGE_W or nx > 1 - _LANE_EDGE_W):
        return "bot_lane"
    if u < 0 and (nx < _LANE_EDGE_W or ny > 1 - _LANE_EDGE_W):
        return "top_lane"
    # Otherwise it's jungle, on whichever side of the map it sits.
    return "enemy_jungle" if _in_enemy_territory(x, y, team_side) else "own_jungle"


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
                    "in_enemy_territory":        _in_enemy_territory(pos["x"], pos["y"], team_side),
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

    # Enemy-territory share is computed from the per-death flag, not zone names, so it
    # stays correct independent of the zone vocabulary (schema 1.1).
    enemy_deaths = sum(1 for d in deaths if d.get("in_enemy_territory"))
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


# ── teammate / relationship context (tier 2 paid depth) ──────────────────────
# Always extracted (the data is already in the match + timeline we pulled — zero extra
# Riot calls), cached in the digest, and surfaced to the coach only at tier 2. The token
# cost lives at format time (coach._format_digest), not here.

def _kda(p: dict) -> float:
    return (p["kills"] + p["assists"]) / max(p["deaths"], 1)


def _participant_brief(p: dict, is_player: bool) -> dict:
    return {
        "champion":             p["championName"],
        "role":                 p.get("teamPosition", ""),
        "kills":                p["kills"],
        "deaths":               p["deaths"],
        "assists":              p["assists"],
        "kda":                  round(_kda(p), 2),
        "gold":                 p["goldEarned"],
        "damage_to_champions":  p["totalDamageDealtToChampions"],
        "is_player":            is_player,
    }


def _lane_outcomes(participants: list, frames: list, player_team: int) -> dict:
    """Gold/CS/level diff per lane at ~15 min — who won and lost their matchup."""
    bench = 15 if len(frames) > 15 else len(frames) - 1
    out: dict = {}
    if bench < 1:
        return out
    for role in ROLE_ORDER:
        ally  = next((p for p in participants
                      if p.get("teamPosition") == role and p["teamId"] == player_team), None)
        enemy = next((p for p in participants
                      if p.get("teamPosition") == role and p["teamId"] != player_team), None)
        if ally is None or enemy is None:
            continue
        af = frames[bench]["participantFrames"].get(str(ally["participantId"]))
        ef = frames[bench]["participantFrames"].get(str(enemy["participantId"]))
        if af is None or ef is None:
            continue
        a_cs = af["minionsKilled"] + af["jungleMinionsKilled"]
        e_cs = ef["minionsKilled"] + ef["jungleMinionsKilled"]
        gold_diff = af["totalGold"] - ef["totalGold"]
        out[role] = {
            "ally":       ally["championName"],
            "enemy":      enemy["championName"],
            "at_minute":  bench,
            "gold_diff":  gold_diff,
            "cs_diff":    a_cs - e_cs,
            "level_diff": af["level"] - ef["level"],
            "winning":    gold_diff > 0,
        }
    return out


def _jungler_impact(participants: list, frames: list, player: dict, pid: int) -> dict | None:
    """How present was the player's own jungler? Proximity early + shared takedowns.

    Returns None when the player has no separate ally jungler (e.g. the player IS the
    jungler, or the role didn't resolve).
    """
    jg = next((p for p in participants
               if p.get("teamPosition") == "JUNGLE"
               and p["teamId"] == player["teamId"]
               and p["participantId"] != pid), None)
    if jg is None:
        return None
    jg_pid = jg["participantId"]

    near = total = 0
    for minute in range(1, min(11, len(frames))):
        pf = frames[minute]["participantFrames"]
        jp = pf.get(str(jg_pid), {}).get("position")
        mp = pf.get(str(pid), {}).get("position")
        if jp is None or mp is None:
            continue
        total += 1
        if _dist(jp["x"], jp["y"], mp["x"], mp["y"]) < _JUNGLER_PROXIMITY:
            near += 1

    shared = 0
    for frame in frames:
        for ev in frame.get("events", []):
            if ev.get("type") != "CHAMPION_KILL":
                continue
            involved = [ev.get("killerId")] + ev.get("assistingParticipantIds", [])
            if pid in involved and jg_pid in involved:
                shared += 1

    return {
        "champion":                    jg["championName"],
        "kills":                       jg["kills"],
        "deaths":                      jg["deaths"],
        "assists":                     jg["assists"],
        "early_proximity_frames":      near,
        "early_frames_sampled":        total,
        "shared_takedowns_with_player": shared,
    }


def _team_context(match: dict, frames: list, player: dict, pid: int) -> dict:
    participants = match["info"]["participants"]
    team    = player["teamId"]
    allies  = [p for p in participants if p["teamId"] == team]
    enemies = [p for p in participants if p["teamId"] != team]

    team_kills = sum(p["kills"] for p in allies) or 1
    team_dmg   = sum(p["totalDamageDealtToChampions"] for p in allies) or 1
    team_gold  = sum(p["goldEarned"] for p in allies) or 1

    carry = max(allies, key=lambda p: (_kda(p), p["totalDamageDealtToChampions"]))
    weak  = min(allies, key=lambda p: (_kda(p), p["totalDamageDealtToChampions"]))

    ranked   = sorted(allies, key=_kda, reverse=True)
    standing = [p["participantId"] for p in ranked].index(pid) + 1  # 1 = best on team
    if   standing == 1: player_standing = "hard_carry"
    elif standing == 2: player_standing = "carry"
    elif standing >= 5: player_standing = "weak_link"
    else:               player_standing = "middle"

    return {
        "allies":  [_participant_brief(p, p["participantId"] == pid) for p in allies],
        "enemies": [_participant_brief(p, False) for p in enemies],
        "summary": {
            "player_kill_share_pct":   round(player["kills"] / team_kills * 100),
            "player_damage_share_pct": round(player["totalDamageDealtToChampions"] / team_dmg * 100),
            "player_gold_share_pct":   round(player["goldEarned"] / team_gold * 100),
            "team_carry":              carry["championName"],
            "team_weak_link":          weak["championName"],
            "player_standing":         player_standing,
        },
        "lane_outcomes": _lane_outcomes(participants, frames, team),
        "jungler":       _jungler_impact(participants, frames, player, pid),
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
        "team_context": _team_context(match, frames, player, pid),
    }
