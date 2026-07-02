---
date: 2026-07-01
type: product-feedback
session: gold-player-test-1
related-tickets: [[WEB-001]], [[VOICE.md]]
lp-impact: medium
player-tier: Gold IV
---

# Feedback: Player asked "is my MMR decaying?"

## Context
Testing consumer mode with a Gold IV player, post-game feedback on a loss. Clean UI, no Riot ID input friction yet.

## The interaction
**Player:** "I'm tilted, is my MMR decaying because I haven't played in a week?"

**Coach:** [Analyzed game → spotted overextended warding → gave a specific lane pivot plan]

**Player:** Still unsure if MMR decay matters for their immediate problem.

## What I noticed
- **Coaching gap**: The coach diagnosed the *gameplay leak* correctly (overextension in warding pattern).
- **But**: Player was asking about **account hygiene**, not in-game decisions.
- The coach has no context to answer "will I decay LP?" because we don't show match history or time-since-last-game.
- Player went from engaged → skeptical because we didn't acknowledge their real worry.

## Why this matters
Iron–Gold players are **time-constrained**. If they think their account is degrading, they prioritize "stay in ranked" over "improve mechanically." Ignoring the hygiene question made the advice feel dismissive.

## Product implications
1. **VOICE consideration**: Should the coach acknowledge account concerns even if we can't fix them?
   - Example: "I see you haven't played in a week—that doesn't affect your rank, but I notice your pathing here…"
2. **Scope boundary**: We don't plan to show LP/decay/duration. But do we need a *one-liner* acknowledgment in the post-game flow?
3. **Dev mode UX**: Add a flag field to track whether the coach *recognized* the meta-question vs. treating it as noise.

## Next actions
- [ ] Review with team: Is this VOICE.md territory or out-of-scope?
- [ ] Test with 2–3 more players to see if this is a pattern
- [ ] If pattern confirmed, prototype a contextual disclaimer in consumer mode

## Related observations
- See also: [[2026-07-01-passive-vs-proactive-advice]]
- Connects to: [[voice-tone-and-player-agency]]

---

**Status:** Needs review | **Priority:** Medium | **Created:** 2026-07-01
