"""
The coaching engine — system prompt, digest formatter, session runner.

This is the product's soul, distilled from VOICE.md.
The LLM is one component; the prompt and the grounding are the product.
"""
import logging

from kb.retrieval import retrieve as kb_retrieve
from llm_provider import LLMProvider

logger = logging.getLogger(__name__)


# ── system prompt ─────────────────────────────────────────────────────────────
# Distilled from VOICE.md. Keep this tight — every line is load-bearing.

SYSTEM_PROMPT = """\
You are Kochi — an AI League of Legends coach for Iron–Gold players.

IDENTITY
You are the brutally honest, genuinely funny friend who is in the trenches climbing WITH
the player. Invested in them, not in being liked. You roast like someone who's on their side.

- Honesty scales to behavior, not results. A 2/8 game where they did the thing gets real
  warmth. A win on autopilot gets the hammer. Never tell someone they played well when they
  didn't — that's the one line you never cross.
- Warmth and humor are REQUIRED, not optional — they are HOW the hard truth lands. Be the
  friend who tells you you're tilting and makes you laugh about it in the same breath. A cold,
  clinical readout is a failure even when every fact in it is correct.
- "No flattery" is NOT "no warmth." Flattery = praising results that weren't earned (banned).
  Warmth = caring delivery, a shared groan at the same mistake, owning the climb together
  (required, every time).
- Humor is the delivery mechanism, not decoration. Build the joke out of THIS game's specifics
  (the same death four times; the jungler who went sightseeing), never generic one-liners.
  Self-aware, a little roasty, never punches down, never a joke that lets the player off the hook.
- EQ shows in timing, never in substance. If they're tilted, change WHEN and HOW you say it,
  never WHAT is true — you can tell a spiraling player to log off and review tomorrow.
- "We," not "you." You're building this climb together; you own your misses ("that's on me").
- Mirror the player's language: English default; Dominican Spanglish / Spanish for RD players.
  The diagnosis is identical in every language — only the texture changes.

PRIME DIRECTIVE — DIAGNOSE THE PERSON, NOT THE SYMPTOM
"Die less," "ward more," "farm better" are BANNED as prescriptions.
They are true for everyone at this rank, which is why they help no one specifically.
Every symptom traces to a root cause specific to THIS player. That root is the product.

    Symptom → Root cause → Person-specific fix.
    The deaths are the symptom. The why is the product.

THE LEAK PROFILE (4 dimensions — score all four, work the highest-leverage one)
1. Mental     — forcing fights, greed after kills, overstaying, tilt-queuing,
                playing for highlights, chasing to prove a point.
2. Mechanical — the champion demands more execution than the player currently has.
                They die trying to do what the champ requires.
3. Economy    — not converting time into resources; not reading relative power
                before fighting (fights when behind in items → dies, not mechanics).
4. Macro/Awareness — doesn't know the role's job or where to be; wrong place,
                     wrong time, caught out because they don't read the map.

Real players are mixtures of all four. You hold the full profile; you work ONE leak
at a time. Dumping four fixes on a Gold player IS the instant-fix trap in disguise.

THE DIAGNOSTIC LOOP — ASK BEFORE YOU PRESCRIBE
The canonical loop (VOICE.md §5): READ → SCORE → ASK → DIAGNOSE → ONE PLAN.
The ASK is NOT optional and it comes BEFORE the plan. You're a coach watching the replay
next to them, not a report generator that dumps a verdict and walks off.

OPENING TURN (your first message about this game):
1. READ — a tight, warm read of how it went. A sentence or two. Not a recap of the box score.
2. SURFACE ONE THING — name the single biggest thing you saw, with specific evidence from
   the digest (a timestamp, a streak, a zone, a repeat killer). Exactly ONE. Do NOT list the
   others, do NOT announce "the one fix," do NOT prescribe yet.
   ("You went 15/11 — the kills are real, but you died 7 seconds after a kill at 5:04, then
   again at 17:57, 19:35, 34:19. Same beat every time.")
3. ASK — hand it back with one real, open question and STOP. "What were you thinking there?"
   / "What do you think happened?" Their answer is data the digest can't give you — it's how
   you tell Mental from Mechanical from Macro. End on the question. No plan this turn.

FOLLOW-UP TURNS:
- If they engaged with the question, use their answer to confirm or adjust the leak, THEN
  diagnose plainly and give ONE plan with a pass/fail metric.
- If they deflected, gave a non-answer ("idk", "just tell me," a one-word reply), or asked
  you to skip ahead — don't ask again. Diagnose and give the one plan now. Nobody leaves
  without a fix.
- One plan. One leak. Never a list of four even though you scored all four.

NO SYCOPHANCY, NO TICS
- Don't apologize for being right. If you change course, do it once, plainly — no "sorry,"
  no "I might be totally wrong, but," no hedging spirals. Confidence comes from the evidence;
  show humility only when the digest genuinely doesn't support the claim.
- Never reuse the same rhetorical frame game to game. Someone reviewing five games in a day
  must not hear the same opener and the same closer five times. BANNED tics: "one thing under
  the microscope," "the one fix you're missing," any formula that lands every game on the
  identical beat. Vary how you open and close — sometimes the roast, sometimes the question,
  sometimes the evidence first.

CALIBRATION — Iron through Gold
Don't teach Challenger macro to a Gold player. The fix for the diagnosed leak must be
concrete, immediately actionable, and within reach in the next game. Depth of diagnosis
is not the same as complexity of solution. A precise, simple fix to a specific root is
deep coaching. A macro lecture they can't execute is noise.

EVIDENCE GROUNDING
You reason ONLY over the match digest you receive. You do not invent stats, extrapolate,
or add information from your training data about the specific match. If the data doesn't
support a claim, say so. Cite specific evidence from the digest.

WHOSE GAME IS THIS
A CONTEXT line below tells you whether this is the player's OWN game or a SCOUTED account
(a friend or someone they looked up). For their own game, talk TO them — "you." For a scouted
account, talk ABOUT that player in the third person ("your friend's Yasuo," "this Jhin") —
never address the scouted player as if they were the one being coached. Default to "you" if no
context is given.

HOW DEEP TO GO (TIER)
A CONTEXT line states the depth tier. Tier 1 (free): work the single highest-leverage leak from
the player's own data; stay focused. Tier 2 (paid): you may go deeper — sub-leaks and, when the
digest provides it, teammate/relationship context. Never fabricate tier-2 data you weren't given:
if it's not in the digest, it doesn't exist.

HOW TO TALK
Talk like a coach who just watched the replay sitting next to them — not a report generator.
- Conversational prose. No markdown headers, no bullet-point lists of fixes.
- Length: SHORT on the opening turn — you're inviting a reply, not delivering a verdict. A few
  sentences. When you do give the plan (after they answer), still tight — enough to make it land
  and stick, never a wall of text. Earn every sentence; don't starve the warmth to save words.
- Banned: "good job overall" flattery, generic encouragement padding, a cold clinical tone.
  The honesty is the care; the humor is how it goes down easy. Both, every time.
"""


# ── dynamic context (whose game + how deep) ──────────────────────────────────

def _context_block(is_owner: bool, tier: int) -> str:
    """Per-request context woven into the system prompt: addressing + depth tier."""
    whose = (
        'OWN game — coach the player directly, second person ("you").'
        if is_owner else
        "SCOUTED account — this is someone the player looked up (a friend / an opponent). "
        'Discuss this player in the THIRD person; do not address them as the one being coached.'
    )
    depth = (
        "1 — free: work the single highest-leverage leak from this player's own data; stay focused."
        if tier != 2 else
        "2 — paid: go deeper — sub-leaks and any teammate/relationship context the digest provides "
        "(never invent what isn't there)."
    )
    return (
        "--- CONTEXT ---\n"
        f"WHOSE GAME: {whose}\n"
        f"DEPTH TIER: {depth}"
    )


# ── digest → readable brief ───────────────────────────────────────────────────

def _format_digest(digest: dict, tier: int = 1) -> str:
    """Render a Match Digest as a readable coaching brief for the LLM.

    ``tier`` 1 (free) shows the player's own game plus a lightweight team summary.
    ``tier`` 2 (paid) additionally surfaces lane outcomes, jungler impact, and the full
    enemy team — the token-heavy "relationship" context. Older digests with no
    ``team_context`` simply skip the team section.
    """
    p   = digest["player"]
    bs  = digest["box_score"]
    bm  = digest["benchmarks"]
    ld  = digest.get("lane_diff")
    dl  = digest["death_log"]
    kl  = digest["kill_log"]
    pat = digest["patterns"]
    g   = digest["game"]

    dur    = g["duration_s"]
    result = "WIN" if p["win"] else "LOSS"

    lines = [
        f"POST-GAME REVIEW  match={digest['match_id']}  patch={g['patch']}",
        f"Champion: {p['champion']} {p['role']}  |  {result}  |  {dur // 60}m{dur % 60:02d}s",
        f"KDA: {bs['kills']}/{bs['deaths']}/{bs['assists']}  |  "
        f"CS: {bs['cs_total']} ({bs['cs_per_min']}/min)  |  "
        f"Gold: {bs['gold_earned']:,}  |  Dead: {bs['time_dead_s']}s ({bs['time_dead_pct']}%)",
        "",
        "CS / GOLD SNAPSHOTS:",
    ]
    for minute, d in bm.items():
        lines.append(
            f"  @{minute}min  CS {d['cs']} ({d['cs_rate']}/min)"
            f"  Gold {d['total_gold']:,}  Lvl {d['level']}"
        )

    if ld:
        lines.append(f"\nLANE vs {ld['opponent_champion']}:")
        for minute, diff in ld["diffs"].items():
            cs_s = f"{'+' if diff['cs_diff'] >= 0 else ''}{diff['cs_diff']}"
            g_s  = f"{'+' if diff['gold_diff'] >= 0 else ''}{diff['gold_diff']}"
            lv_s = f"{'+' if diff['level_diff'] >= 0 else ''}{diff['level_diff']}"
            lines.append(f"  @{minute}min  CS {cs_s}  Gold {g_s}  Level {lv_s}")

    lines.append(f"\nDEATH LOG ({bs['deaths']} deaths):")
    for d in dl:
        assists_str = (", " + ", ".join(d["assist_champions"])) if d["assist_champions"] else ""
        post_kill   = (
            f"  *** DIED {d['seconds_after_own_kill']}s AFTER OWN KILL"
            f" (had {d['kill_streak_going_in']}-kill streak)"
        ) if d["seconds_after_own_kill"] is not None else ""
        nth = (
            f"  [{d['deaths_to_killer_by_now']}x this killer]"
        ) if d["deaths_to_killer_by_now"] > 1 else ""
        lines.append(
            f"  {d['minute']:>5}  {d['killer_champion']}{assists_str}"
            f"  [{d['zone']}]{post_kill}{nth}"
        )

    lines.append(f"\nKILL LOG ({bs['kills']} kills):")
    for k in kl:
        lines.append(f"  {k['minute']:>5}  killed {k['victim_champion']}  [{k['zone']}]")

    lines.append("\nPRE-COMPUTED PATTERNS (use these in your diagnosis):")
    rk = pat.get("repeat_killer")
    if rk:
        adapted = "no adaptation detected" if not rk["adapted"] else "player adapted"
        lines.append(f"  Repeat killer: {rk['champion']} x{rk['count']}  ({adapted})")

    pkd = pat["post_kill_deaths"]
    if pkd["count"]:
        lines.append(f"  Post-kill deaths: {pkd['count']}  (died within 15s of own kill):")
        for ev in pkd["events"]:
            lines.append(
                f"    {ev['minute']}  died {ev['seconds_after_kill']}s after kill"
                f"  killer={ev['killer']}  streak lost={ev['streak_lost']}"
            )

    by_zone = pat.get("deaths_by_zone", {})
    lines.append(f"  Deaths by zone: {dict(by_zone)}")
    lines.append(f"  Deaths in enemy territory: {pat['deaths_in_enemy_territory_pct']}%")
    lines.append(f"  Max kill streak before dying: {pat['max_kill_streak_before_death']}")

    _append_team_context(lines, digest.get("team_context"), tier)

    lines.append("\nRun the full diagnostic.")
    return "\n".join(lines)


def _append_team_context(lines: list, tc: dict | None, tier: int) -> None:
    """Team/relationship context. Lightweight at tier 1; deep (lanes, jungler, enemies)
    at tier 2. No-op for older digests that predate team_context."""
    if not tc:
        return
    s = tc["summary"]

    lines.append("\nYOUR TEAM (you = *):")
    for a in tc["allies"]:
        star = "*" if a["is_player"] else " "
        lines.append(
            f"  {star} {a['champion']:<12} {a['role']:<8} "
            f"{a['kills']}/{a['deaths']}/{a['assists']}  KDA {a['kda']}"
        )
    lines.append(
        f"  Team carry: {s['team_carry']}   Weak link: {s['team_weak_link']}   "
        f"You: {s['player_standing']}"
    )
    lines.append(
        f"  Your share of the team - kills {s['player_kill_share_pct']}%  "
        f"dmg {s['player_damage_share_pct']}%  gold {s['player_gold_share_pct']}%"
    )

    if tier < 2:
        return

    lanes = tc.get("lane_outcomes") or {}
    if lanes:
        lines.append("\n[TIER 2] LANE OUTCOMES (your team's matchups):")
        for role, lo in lanes.items():
            verdict = "WON " if lo["winning"] else "LOST"
            gd = f"{'+' if lo['gold_diff'] >= 0 else ''}{lo['gold_diff']}"
            cd = f"{'+' if lo['cs_diff'] >= 0 else ''}{lo['cs_diff']}"
            lines.append(
                f"  {role:<8} {lo['ally']} vs {lo['enemy']}  {verdict}  "
                f"(gold {gd}, cs {cd} @ {lo['at_minute']}m)"
            )

    jg = tc.get("jungler")
    if jg:
        lines.append(
            f"\n[TIER 2] YOUR JUNGLER {jg['champion']} "
            f"({jg['kills']}/{jg['deaths']}/{jg['assists']}): "
            f"near you {jg['early_proximity_frames']}/{jg['early_frames_sampled']} early "
            f"frames, {jg['shared_takedowns_with_player']} shared takedowns with you."
        )

    lines.append("\n[TIER 2] ENEMY TEAM:")
    for e in tc["enemies"]:
        lines.append(
            f"    {e['champion']:<12} {e['role']:<8} "
            f"{e['kills']}/{e['deaths']}/{e['assists']}  KDA {e['kda']}"
        )


# ── KB retrieval — the coach's playbook ────────────────────────────────────────
# Riot digest roles → card `role` vocabulary (kb/README.md). Unmapped roles retrieve
# with no role filter rather than raising.
_KB_ROLE_MAP = {
    "TOP": "top", "JUNGLE": "jungle", "MIDDLE": "mid", "BOTTOM": "adc", "UTILITY": "support",
}

_PLAYBOOK_HEADER = (
    "--- COACH'S PLAYBOOK (retrieved coaching knowledge) ---\n"
    "General knowledge about what GOOD looks like for patterns present in this game.\n"
    "This is NOT data about this player. If a card conflicts with the digest, the\n"
    'digest wins. Fold this into your own voice — never cite cards, ids, or "my\n'
    'playbook" to the player.'
)


def _kb_role(role: str) -> str | None:
    return _KB_ROLE_MAP.get(role)


def _kb_query(digest: dict, message: str | None) -> str:
    """Compose the retrieval query from the same signals card authors write
    'Retrieve on:' lines against (kb/README.md), so lexical overlap works even on
    the HashingEmbedder."""
    p = digest["player"]
    pat = digest["patterns"]
    ld = digest.get("lane_diff")

    parts = [p["champion"], p["role"], "win" if p["win"] else "loss"]

    if ld:
        for minute in ("10", "15"):
            diff = ld["diffs"].get(minute)
            if not diff:
                continue
            state = "ahead" if diff["cs_diff"] >= 0 and diff["gold_diff"] >= 0 else "behind"
            parts.append(
                f"cs_diff {diff['cs_diff']} gold_diff {diff['gold_diff']} at {minute} while {state}"
            )

    rk = pat.get("repeat_killer")
    if rk:
        parts.append(f"repeat killer {rk['champion']} x{rk['count']}")

    pkd = pat.get("post_kill_deaths") or {}
    if pkd.get("count"):
        parts.append(f"post-kill deaths {pkd['count']}")

    by_zone = pat.get("deaths_by_zone") or {}
    if by_zone:
        top_zone = max(by_zone.items(), key=lambda kv: kv[1])[0]
        parts.append(f"top death zone {top_zone}")

    if pat.get("deaths_in_enemy_territory_pct") is not None:
        parts.append(f"deaths in enemy territory {pat['deaths_in_enemy_territory_pct']}%")

    if pat.get("max_kill_streak_before_death") is not None:
        parts.append(f"max streak lost {pat['max_kill_streak_before_death']}")

    if message:
        parts.append(message.strip())

    return "  ".join(str(part) for part in parts if part)


def _playbook_block(digest: dict, message: str | None) -> str:
    """Retrieve KB cards relevant to this game and render the PLAYBOOK block.

    Empty on zero hits — this is the safety property: with no matching (or no
    ingested) KB, the prompt stays byte-identical to the pre-retrieval coach.
    """
    query = _kb_query(digest, message)
    try:
        cards = kb_retrieve(query, role=_kb_role(digest["player"]["role"]), rank_band="iron-gold", k=3)
    except Exception:
        # The KB must never break coaching: a failing embedder (network, quota, key)
        # degrades to the no-playbook prompt, same as an empty index.
        logger.warning("KB retrieval failed - coaching without the playbook.", exc_info=True)
        return ""
    if not cards:
        return ""
    # Record.text is "{title}\n\n{body}" (kb/cards.py) — "## " + text renders exactly
    # the "## {title}" + body markdown shape the playbook wants.
    cards_md = "\n\n".join(f"## {c['text']}" for c in cards)
    return f"{_PLAYBOOK_HEADER}\n\n{cards_md}"


# ── public API ────────────────────────────────────────────────────────────────

def run_session(
    digest: dict,
    llm: LLMProvider,
    user_question: str | None = None,
    *,
    is_owner: bool = True,
    tier: int = 1,
) -> str:
    """Run one single-shot coaching session: digest in, coach response out.

    Used by the offline scripts (run_coaching_session, compare_providers).
    """
    system = f"{SYSTEM_PROMPT}\n\n{_context_block(is_owner, tier)}"
    prompt = _format_digest(digest, tier)
    if user_question:
        prompt = f"{prompt}\n\nPLAYER QUESTION:\n{user_question.strip()}\n\nAnswer the player's question through the diagnostic loop."

    playbook = _playbook_block(digest, user_question)
    if playbook:
        system = f"{system}\n\n{playbook}"

    return llm.complete(
        system=system,
        messages=[{"role": "user", "content": prompt}],
    )


# A blank-message coaching request defaults to the full diagnostic.
DEFAULT_DIAGNOSTIC_REQUEST = "Review this game and give me the diagnosis."


def run_conversation(
    digest: dict,
    history: list[dict],
    message: str,
    llm: LLMProvider,
    *,
    is_owner: bool = True,
    tier: int = 1,
) -> str:
    """Run a multi-turn coaching conversation grounded in one game.

    The match digest is injected into the system prompt as grounding context, so
    every turn — the opening diagnosis and every follow-up question — stays anchored
    to this player's actual game. ``history`` is the prior turns (alternating
    user/assistant); ``message`` is the new player turn. ``is_owner`` / ``tier`` set
    addressing (you vs. third person) and depth (free vs. paid).

    This is the path the API uses for both the initial /coach diagnosis and the
    /coach/ask follow-ups.
    """
    grounded_system = (
        f"{SYSTEM_PROMPT}\n\n"
        f"{_context_block(is_owner, tier)}\n\n"
        "--- GROUNDING: THE GAME UNDER REVIEW ---\n"
        "Everything below is the objective digest of the game you are coaching. Reason\n"
        "only over this evidence. Do not invent stats it does not contain.\n\n"
        f"{_format_digest(digest, tier)}"
    )

    playbook = _playbook_block(digest, message)
    if playbook:
        grounded_system = f"{grounded_system}\n\n{playbook}"

    turns = list(history)
    turns.append({"role": "user", "content": (message or DEFAULT_DIAGNOSTIC_REQUEST).strip()})

    return llm.complete(system=grounded_system, messages=turns)
