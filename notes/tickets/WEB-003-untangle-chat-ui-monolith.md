---
id: WEB-003
title: Untangle the chat UI monolith — split page.tsx into components/hooks/lib
owner: qwen
status: ready
priority: p1
created: 2026-07-01
updated: 2026-07-01
depends_on: []
related: ["[[scalability-audit-2026-07-01]]"]
---

# WEB-003 — Untangle the chat UI monolith (behavior-preserving refactor)

> **Owner:** Qwen. **Contract owner:** Claude Code.
> **Ownership note:** AGENTS.md §4 defaults web work to Codex — Juan has explicitly
> assigned this ticket to Qwen. That assignment overrides the default lane for this
> ticket only. If anything here seems to require touching the engine (`engine/`) or an
> API contract, STOP and flag it — do not proceed.
> **Scope:** `app/` + `components/` only. Do **not** touch `engine/`, `app/api/*` route
> logic, or any request/response shape. Never put Riot or LLM keys in browser code.
> Read `AGENTS.md` §2 + §5 and `STYLE_GUIDE.md` before starting.

## Goal

`app/page.tsx` is a 1,358-line monolith: one `Home()` component holding ~25 `useState`
hooks, all shared types, localStorage parsers, API helpers, the consumer chat, the dev
harness (3 panels), and the recall A/B system. Every web ticket contends over this one
file. Split it into small, single-purpose modules so the next UI ticket (a visual
redesign) can work on clean parts.

**This is a refactor, NOT a redesign.** After this ticket the app must look and behave
**exactly** as it does today — pixel-identical, feature-identical. If you are tempted to
"improve" something visual or behavioral, don't; note it at the bottom of this ticket
instead.

## Hard rules

1. **No behavior change.** Same flows, same copy, same styling, same network calls.
2. **localStorage keys stay identical** (`kochi:view-mode`, `kochi:active-session`,
   `kochi:messages`, `kochi:intro-seen`) — users' saved state must survive the refactor.
3. **No new dependencies.** No UI libraries, no state-management libraries. React +
   what's already in package.json.
4. TypeScript strict, no `any` without a written reason (AGENTS.md §5).
5. Existing tests must keep passing unchanged (`app/__tests__/`, `app/api/chat/route.test.ts`,
   `app/lib/kochiMock.test.ts`). Do not weaken or delete a test to make it pass.

## Target structure (guideline — adjust names if something clearly fits better)

```
app/
  page.tsx                     # thin composition only — target < ~150 lines
  lib/
    chatTypes.ts               # ChatRole, SourceMode, ViewMode, ChatMessage, Tier, … (all shared types)
    chatStorage.ts             # storage keys + parseStoredActiveSession/parseStoredMessages + guards
    chatApi.ts                 # /api/chat, /api/matches, /api/conversations fetch helpers,
                               # payload building, apiErrorMessage, quota (429) handling
  hooks/
    useChatSession.ts          # messages, draft, isSending, activeSession, send flow, quota message
    useRecall.ts               # the whole recall A/B slot state block (inputs/conversations/
                               # messages/drafts/errors/loading/sending per slot)
components/
  Navbar.tsx                   # header + view-mode toggle
  ChatWindow.tsx               # message list + bubbles + thinking state (wraps VirtualChat)
  Composer.tsx                 # textarea, Enter-to-send, send button
  SourceSelector.tsx           # dev-mode demo/cached/riot grid + region/match-index controls
  ConsumerSourcePicker.tsx     # consumer-mode demo/Riot-ID entry
  DevPanels/
    IterationPanel.tsx
    RecallPanel.tsx
    ABPanel.tsx
  IntroOverlay.tsx             # moved out of page.tsx as-is
  SakuraLeaves.tsx             # moved out of page.tsx as-is
```

Guidance:
- Move code, don't rewrite it. Prefer cut-paste-and-import over re-implementation.
- Props over context; lift state only as far as it's actually shared. The `Home()`
  component should end up orchestrating hooks + composing components, nothing else.
- `globals.css` may be split per-component ONLY if the resulting styles are byte-for-byte
  equivalent; if unsure, leave `globals.css` alone this ticket.
- Keep functions small and single-purpose; comment the *why*, not the *what*.

## Acceptance criteria

- [ ] `app/page.tsx` is under ~150 lines and contains no type definitions, no parsers,
      no fetch logic, and no JSX for panels/composer/bubbles — composition only.
- [ ] All existing tests pass, unmodified: `npm test` (or the repo's test command) is green.
- [ ] `npx tsc --noEmit` is clean, strict mode, no new `any`.
- [ ] Manual smoke (document what you did): consumer mode — send a message on the demo
      game, get a reply, refresh, conversation persists. Dev mode — source selector,
      tier toggle, model dropdown, recall panel load a conversation, A/B panel renders.
- [ ] localStorage state written by the pre-refactor app still loads (same keys, same shapes).
- [ ] No network-visible change: same endpoints, same request bodies (spot-check in
      devtools that `/api/chat` payloads are unchanged).
- [ ] No Riot/LLM keys anywhere in `app/` or `components/`.

## Out of scope (flag, don't build)

- Any visual/UX change — that's the follow-up redesign ticket (WEB-004, not yet written).
- Touching `app/api/*` handler logic, the engine, or any contract in ARCHITECTURE.md §9.1.
- New dependencies, state libraries, CSS frameworks.
- "While I'm here" fixes. Note them below instead.

## Verify (Juan's confirm-gate)

1. `scripts/start-kochi-full.cmd` → app on :3000 against the engine on :8000.
2. Consumer mode: chat with the demo game; refresh mid-conversation; context survives.
3. Dev mode: flip every control that existed before — nothing missing, nothing moved.
4. `npm test` + `npx tsc --noEmit` both clean.

## Notes / observations (append during work)

—

---

## Completion report (append when moving to in_review — AGENTS.md §6)

- **What I did** —
- **How** —
- **What I touched** —
- **Tests** —
- **Risks / watch-outs** —
- **Verify** —
