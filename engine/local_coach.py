"""Local evidence-based coach fallback.

This is not the product engine; it exists so the web prototype stays testable when
LLM credentials are absent. The real coaching path is still `coach.run_session()`.
"""


def generate_local_coach_response(digest: dict, user_question: str) -> str:
    player = digest["player"]
    score = digest["box_score"]
    patterns = digest["patterns"]
    repeat_killer = patterns.get("repeat_killer") or {}
    post_kill_deaths = patterns.get("post_kill_deaths", {})

    champion = player["champion"]
    role = player["role"].lower()
    result = "win" if player["win"] else "loss"
    killer = repeat_killer.get("champion", "the same champion")
    killer_count = repeat_killer.get("count", 0)
    post_kill_count = post_kill_deaths.get("count", 0)
    enemy_pct = patterns.get("deaths_in_enemy_territory_pct", 0)

    question = user_question.lower()
    if "death" in question or "died" in question or "int" in question:
        return (
            f"The main leak is reset discipline. In this {champion} {role} {result}, "
            f"we died {score['deaths']} times, {post_kill_count} right after our own kill, "
            f"and {killer} killed us {killer_count} times. That is not bad luck; it is a "
            "pattern of winning a moment and then donating the shutdown. Next game, after "
            "every kill, pause for wave state, nearest enemy jungler threat, and objective "
            "timer. If two are unclear, reset instead of chasing."
        )

    if "plan" in question or "fix" in question or "practice" in question:
        return (
            "One plan: play the next ranked game with a post-kill reset rule. After every "
            "kill, spend three seconds checking minimap, wave, and nearest objective. Pass "
            "metric: zero deaths within 15 seconds of our own kill. If we hit that, the "
            "flashy score starts turning into actual wins."
        )

    return (
        f"Sample engine read: {champion} {role}, {result}, {score['kills']}/{score['deaths']}/"
        f"{score['assists']}, {score['cs_per_min']} CS/min. The score looks strong, but "
        f"{enemy_pct}% of deaths happened in enemy territory and {killer} punished us "
        f"{killer_count} times. Primary diagnosis: we are not converting leads; we are "
        "overextending after winning small fights."
    )
