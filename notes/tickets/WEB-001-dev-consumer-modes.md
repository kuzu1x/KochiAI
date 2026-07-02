---
id: WEB-001
title: Dev mode / Consumer mode + durable memory + Enter-to-send
owner: codex
status: in_review    # implemented (see chat UI restructure commits); awaiting Juan's confirm-gate
priority: p1
created: 2026-06-30
updated: 2026-07-01
depends_on: []
related: []
---

# WEB-001 — Dev mode / Consumer mode + durable memory + Enter-to-send

> **Owner:** Codex (web layer). **Contract owner:** Claude Code (engine).
> **Scope:** Next.js web layer only (`app/`). **Do NOT touch the Python engine** (`engine/`),
> and never put Riot or LLM keys in the browser. Read `AGENTS.md` §2 + §4 first.

## Goal

The current UI is a dev harness. Split it into two views behind a toggle so Juan can compare
them and start shaping the real product:

- **Consumer mode** — what a real Iron–Gold player sees: a clean chat, nothing else.
- **Dev mode** — the harness: source selector, source badges, raw engine errors, match/conversation ids.

Also fix three concrete things along the way: **Enter-to-send**, **durable server-side memory**
(adopt `conversation_id`), and **cleaner message bubbles**.

---

## The engine contract you build against (already live — do not change the engine)

The engine runs at `KOCHI_ENGINE_URL` (default `http://127.0.0.1:8000`). Your Next.js routes
(`app/api/chat/route.ts`, `app/api/matches/route.ts`) already proxy to it. Relevant shapes:

**Engine responses** (every `/coach*` route returns the same shape):
```json
{ "reply": "string",
  "source": "llm" | "local_fallback",
  "match_id": "string | null",
  "conversation_id": 123 }      // int | null — NEW, must be threaded through
```
- HTTP 4xx/5xx from the engine = an error with `{ "detail": "..." }`. The Next.js layer
  surfaces these as `source: "engine_error"` today — keep that.

**Engine requests** (all accept an optional `conversation_id`):
- `POST /coach` — `{ message, match_id?, digest?, use_demo_digest?, conversation_id? }`
- `POST /coach/ask` — same as `/coach` **plus** `history?: [{role,content}]`
- `POST /coach/analyze` — `{ game_name, tag_line, platform?, index?, message?, conversation_id? }`

**`conversation_id` semantics (the important part):**
- The engine returns a `conversation_id` on the FIRST call.
- If you send it back on later calls, the engine loads that conversation's history **from its
  own database** and ignores client `history`. This makes memory durable (survives refresh).
- If you omit it, the engine opens a new conversation and falls back to client `history`.
- **Therefore:** store the `conversation_id` per active review and send it on every follow-up.

---

## Tasks

### 1. Thread `conversation_id` end to end (durable memory)
- `app/api/chat/route.ts`: read `conversation_id` from the engine response and return it to the
  browser (alongside `reply`, `source`, `matchId`). Accept `conversationId` from the browser
  request and pass it into every engine body (`/coach`, `/coach/ask`, `/coach/analyze`).
- `app/page.tsx`: store `conversationId` in the active-session state. Send it on every follow-up.
  Reset it to `null` only when the user starts a NEW review (changes source mode or clicks
  "Review game"). Keep sending client `history` as a fallback for now — the engine prefers the
  id when present, so this is backward-safe.

### 2. Enter-to-send
- In the composer `<textarea>` (`app/page.tsx`): add `onKeyDown` — **Enter submits**,
  **Shift+Enter inserts a newline**. (A textarea does not submit on Enter by default; that's the bug.)
- Keep the Send button working and disabled while `isSending` or the draft is empty.

### 3. Mode toggle: dev vs consumer
- Add a top-level `viewMode: "consumer" | "dev"` state (default `consumer`), with a small toggle
  in the header. Persist the choice (localStorage is fine).
- **Consumer mode shows:** the chat (message list + composer + prompt chips) only. For the game
  source, default to the demo game silently, OR a single clean "Connect Riot ID" entry — your call,
  keep it minimal. Hide: the demo/cached/riot selector grid, the source badges, the "Active: …"
  label, and raw engine error text (show a friendly "Kochi hit a snag, try again" instead).
- **Dev mode shows:** everything currently on screen — source selector (demo/cached/riot), the
  per-message `source` badge (`llm` / `local_fallback` / `engine_error`), match id, conversation id,
  and the raw engine error detail. This is the debugging view; keep it information-dense.

### 4. Consumer-mode bubble polish
- Cleaner message bubbles (assistant vs user), readable spacing, a real "thinking" state.
- No `source`/`matchId`/`conversationId` chrome visible in consumer mode.

---

## Acceptance criteria
- [ ] Pressing Enter sends; Shift+Enter makes a newline.
- [ ] After the first reply, follow-ups carry `conversation_id`; refreshing the page and continuing
      the same review still has context (server-side memory works without client history).
- [ ] Toggling to consumer mode hides all dev chrome (selectors, badges, ids, raw errors).
- [ ] Toggling to dev mode shows `source` badge, `match_id`, `conversation_id`, and raw error detail.
- [ ] No Riot/LLM keys anywhere in `app/` client code. Engine untouched.

## Out of scope (flag, don't build)
- Auth / accounts, billing, real onboarding, mobile-native. Consumer mode is a *view*, not a full
  product yet — just the clean chat surface.

## Files
- `app/page.tsx` — the chat UI, state, modes, composer.
- `app/api/chat/route.ts` — proxy; thread `conversation_id`.
- `app/api/matches/route.ts` — existing `/matches` proxy (no change expected).
- `app/globals.css` — styling for the two modes.
