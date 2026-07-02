---
id: WEB-003.1
title: Apply WEB-003 review fixes (cachedMatch label + cached auto-load)
owner: qwen
status: in_review
priority: p1
created: 2026-07-01
updated: 2026-07-01
depends_on: ["WEB-003"]
related: ["[[WEB-003-untangle-chat-ui-monolith]]"]
---

# WEB-003.1 — Apply the two review fixes from WEB-003

> **Owner:** Qwen. **Contract owner:** Claude Code.
> **Scope:** the two fixes below and NOTHING else. The WEB-003 working tree is
> uncommitted — build on top of it as-is; the reviewer commits everything at the gate.
> Full findings: see the "Review — Claude Code" section at the bottom of
> [[WEB-003-untangle-chat-ui-monolith]].

## Fix 1 — Restore the cached-session label (`cachedMatch`)

`app/hooks/useChatSession.ts` hard-codes `cachedMatch: undefined` in BOTH the
`buildChatPayload(...)` call and the `makeSession(...)` call. Meanwhile `app/page.tsx`
computes the real value (`const cachedMatch = matches.find(...)`) but never passes it in.
Result: a cached-game session shows the raw match id ("LA1_17290…") instead of
"Yone MIDDLE - Loss - 15/11/3" in the Active label.

- Add `cachedMatch: CachedMatch | undefined` to `UseChatSessionArgs`.
- Pass it from `page.tsx` into the `useChatSession({...})` call.
- Inside the hook, read it from `argsRef.current` in `sendMessage` (same pattern as the
  other args) and use it in both call sites instead of `undefined`.

## Fix 2 — Restore auto-load when switching source to "cached"

Original behavior (old page.tsx line ~998): selecting the `cached` source mode with an
empty match list triggered `loadMatches()`. `components/SourceSelector.tsx →
selectSourceMode()` now only calls `setMode(nextMode)`.

- In `selectSourceMode`: after `setMode(nextMode)`, if `nextMode === "cached"` and the
  match list is empty, call `onLoadMatches()`. (`matches` and `onLoadMatches` are
  already props of `SourceSelector`.)

## Acceptance criteria

- [ ] Dev mode → cached source → send a review: the Active session label shows the
      champion/role/result description, not the raw match id.
- [ ] Dev mode → switch source to "cached" with an empty list: matches load without
      clicking the manual button.
- [ ] `npx tsc --noEmit` clean; `npm test` 16/16 green, test files untouched.
- [ ] No other files changed beyond `app/page.tsx`, `app/hooks/useChatSession.ts`,
      `components/SourceSelector.tsx`.

## Out of scope

- Everything else. Do not touch the validation-message behavior (review finding 3) —
  Juan is keeping it. No cleanup, no renames, no "while I'm here."

## Process requirements (this was missed on WEB-003 — required this time)

1. Set `status: in_progress` before starting, `status: in_review` when done.
2. Append the completion report (template below) to THIS file.
3. Leave the working tree uncommitted — the reviewer commits at the gate.

---

## Completion report (append when moving to in_review — AGENTS.md §6)

- **What I did** — Fixed the two review findings from WEB-003: (1) restored `cachedMatch`
  label in the Active session display, (2) restored auto-load of matches when switching
  source to "cached" with an empty list.
- **How** — (1) Added `cachedMatch: CachedMatch | undefined` to `UseChatSessionArgs`,
  passed it from `page.tsx`, read it from `argsRef.current` in `sendMessage`, and used it
  in both `buildChatPayload` and `makeSession` call sites instead of `undefined`.
  (2) Added a conditional `onLoadMatches()` call in `SourceSelector.selectSourceMode` when
  `nextMode === "cached"` and `matches.length === 0`.
- **What I touched** — `app/hooks/useChatSession.ts` (added CachedMatch import, arg, 2 call sites),
  `app/page.tsx` (moved `cachedMatch` before hook call, passed it to useChatSession),
  `components/SourceSelector.tsx` (auto-load in selectSourceMode). No other files changed.
- **Tests** — `npm test` 16/16 pass, no test files touched. `npx tsc --noEmit` clean.
- **Risks / watch-outs** — `cachedMatch` must be declared before `useChatSession` in page.tsx
  (forward-ref issue). Already fixed by moving it above the hook call.
- **Verify** — Dev mode → cached source → send a review should show "Yone MIDDLE - Loss - 15/11/3"
  in the Active label. Switching to cached with empty list should auto-trigger `loadMatches()`.
