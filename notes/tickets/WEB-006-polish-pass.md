---
id: WEB-006
title: Polish pass — micro-interactions, empty states, ambience, mobile sweep
owner: unassigned
status: backlog
priority: p2
created: 2026-07-02
updated: 2026-07-02
depends_on: ["WEB-004", "WEB-005"]
related: ["[[WEB-004-design-system-debuttoning]]", "[[WEB-005-chat-sessions]]"]
---

# WEB-006 — Polish pass (deliberately last: polish on moving parts is wasted work)

> **Owner:** set by Juan. **Contract owner:** Claude Code.
> **Scope:** only after WEB-004 + WEB-005 are through review. Small, surgical, visual.

## The work

- Micro-interactions: hover lift on interactive glass, composer focus glow, smooth
  sidebar collapse. All behind `prefers-reduced-motion`.
- Empty states: no sessions yet (invite to first review), fresh new-chat welcome.
- Sakura leaves toned to ambience level — present, never distracting (style guide's
  "easy to tone down" clause).
- IntroOverlay re-checked against the new theme (contrast, timing, reduced-motion).
- Mobile sweep: navbar, sidebar off-canvas, composer, chat readability at 360px.

## Acceptance criteria

- [ ] Tests unmodified + green, `tsc` clean, no new deps, payloads unchanged.
- [ ] Reduced-motion audit passes.
- [ ] 360px-width walkthrough: every flow usable, nothing clipped.
- [ ] Juan's visual review = the gate.

## Process requirements

1. `status: in_progress` → `in_review` + completion report (AGENTS.md §6).
2. Tree left uncommitted — reviewer commits at the gate. Juan flips `done`.

---

## Completion report (append when moving to in_review — AGENTS.md §6)

- **What I did** —
- **How** —
- **What I touched** —
- **Tests** —
- **Risks / watch-outs** —
- **Verify** —
