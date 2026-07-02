---
id: WEB-002
title: Wire the tier (free/paid) switch + adapt to the new conversational coach
owner: codex
status: in_review    # all acceptance boxes checked; tier-2 reply depth still needs live QA; awaiting confirm-gate
priority: p1
created: 2026-06-30
updated: 2026-07-01
depends_on: ["WEB-001"]
related: []
---

# WEB-002 — Wire the tier (free/paid) switch + adapt to the new conversational coach

> **Owner:** Codex (web layer). **Contract owner:** Claude Code (engine).
> **Scope:** Next.js web layer only (`app/`). **Do NOT touch the Python engine** (`engine/`),
> and never put Riot or LLM keys in the browser. Read `AGENTS.md` §2 + §4 first.
> **Depends on WEB-001** (conversation threading) — that ticket is now load-bearing, see §A.

## What changed in the engine (context — already live, do not change it)

Driven by Juan's v0.1.0 coach feedback (`other resources/forclaude_coachfeedback_v0_1_0.md`).
Four engine changes landed. Three are invisible to you; **two change how the web should behave.**

1. **The coach is now conversational by design (the big one).** The opening reply no longer
   dumps a diagnosis + plan. It reads the game, surfaces the ONE biggest mistake with evidence,
   asks a real question ("what do you think happened there?"), and **stops** — no plan yet. The
   plan comes on the *next* turn, shaped by the player's answer (or immediately if the player
   deflects with "idk" / "just tell me"). → This makes carrying the conversation **mandatory**, not
   a nice-to-have. See §A.
2. **Tier (free vs paid depth).** Every `/coach*` request now accepts an optional `tier`. Tier 1
   (free) coaches the player's own game; tier 2 (paid) adds teammate/relationship analysis (lane
   outcomes, jungler impact, "was it me or them?"). → Wire this through. See §B.
3. **Owner vs scouted** (engine-internal). The engine knows whether a looked-up account is Juan's
   own (`OWNER_PUUID`) or someone he scouted, and addresses them in 2nd vs 3rd person automatically.
   **No web change required for it to work.** Optional UX polish in §C.
4. **Digest schema 1.0 → 1.2** (lane-aware death zones + `team_context`). Only matters if dev mode
   renders raw digest internals. Optional, §D.

## The engine contract you build against

Response shape gains one optional field, `model` (which `provider:model` produced the reply — dev
visibility): `{ reply, source, match_id, conversation_id, model }`. Requests gain two optional
fields, `tier` and `model`:

- `POST /coach`        — `{ message, match_id?, digest?, use_demo_digest?, conversation_id?, tier?, model? }`
- `POST /coach/ask`    — same **plus** `history?: [{role,content}]`
- `POST /coach/analyze`— `{ game_name, tag_line, platform?, index?, message?, conversation_id?, tier?, model? }`

`tier`: `1` | `2` | omitted. Omitted → engine default (`COACH_TIER`, currently `1`). Invalid/missing
is safe (falls back to 1).
`model`: `'haiku'` | `'sonnet'` | `'flash'` | a full model id | omitted. Omitted → engine default
(`COACH_MODEL`). **Dev-only**, same security stance as `tier` — production never lets the browser
pick the model (cost). See §B.

---

## A. Make the conversational loop actually work (depends on WEB-001) — REQUIRED

The new voice breaks if a follow-up turn doesn't carry the prior turns. Concretely: the coach asks
"what were you thinking there?" on turn 1; the player answers on turn 2; if turn 2 reaches the engine
**without** the previous turns (no `conversation_id` and no `history`), the coach has amnesia and the
loop collapses.

- Finish WEB-001's `conversation_id` threading, **or** at minimum guarantee `history` is sent on every
  follow-up (`/coach/ask`) along with the same `match_id`/digest as the opening turn.
- Do **not** reset the thread between the opening question and the player's answer. Reset only when the
  player starts a genuinely new review (new game / new source).
- Heads-up for QA: **opening replies are now short and end on a question.** That is intended — not a
  truncation bug. Don't "fix" it.

## B. Wire the `tier` switch — REQUIRED

- `app/api/chat/route.ts`: accept `tier` from the browser request and pass it into every engine body.
- `app/page.tsx`:
  - **Dev mode:** add a small `Tier 1 / Tier 2` toggle next to the source selector so Juan can flip
    depth and compare. Default 1. Add a **model dropdown** beside it (`haiku` / `sonnet` / engine
    default) sending `model` on the request — this is the live Haiku-vs-Sonnet A/B. Surface the
    returned `model` on the message (dev mode only) so it's clear which model wrote each reply.
  - **Consumer mode:** the tier is the user's **plan**, not a user-facing toggle. For now hardcode
    `tier: 1` (everyone's on free). When billing exists (M3), derive it from the authenticated plan.
- **Security (important):** in production the tier must be decided **server-side** in the Next.js layer
  from the user's plan — never trust a `tier` value sent by the browser, or a free user just sends
  `tier: 2`. The dev-mode toggle is a dev-only override and should not exist in the consumer build.
- Cost note: tier 2 sends more context = more tokens per reply. Keep free = tier 1.

## C. (Optional) Scouting badge

When Juan reviews an account that isn't his own (Riot ID tab, someone else's name), the engine already
coaches it in the third person. Optional polish: show a small "Scouting" badge so it's visually clear
this isn't his own game. *Note:* the engine response doesn't currently return an `is_owner` flag — if
you want one to drive the badge, ask Claude Code to add it to `CoachResponse` (small engine change).

## D. (Optional) Dev-mode digest panel

If dev mode shows raw digest internals: schema is now `1.2`, death `zone` values changed to lane-aware
names (`top_lane` / `mid_lane` / `bot_lane` / `river` / `own_jungle` / `enemy_jungle` / `*_base`), and a
`team_context` block appears (only meaningful at tier 2). Nothing required — just don't assume the old
zone vocabulary.

---

## Acceptance criteria
- [x] A follow-up message reaches the engine with the prior turns (via `conversation_id` or `history`) —
      answering the coach's opening question produces a coherent, context-aware plan.
- [x] Dev mode has a working Tier 1 / Tier 2 toggle; the value reaches the engine. Live reply-depth
      difference still needs QA against a running engine/model.
- [x] Consumer mode sends `tier: 1` and exposes no tier toggle.
- [x] No Riot/LLM keys in `app/` client code. Engine untouched.

## Out of scope (flag, don't build)
- Billing / plan enforcement (M3). Auth. The `is_owner` flag (engine change — ask first).

## Files
- `app/page.tsx` — tier toggle (dev), thread tier + conversation through follow-ups.
- `app/api/chat/route.ts` — proxy `tier` and `conversation_id` to the engine.
