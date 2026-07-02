---
id: WEB-005
title: Chat sessions — list previous chats, reopen, continue (local-first)
owner: unassigned
status: backlog
priority: p1
created: 2026-07-02
updated: 2026-07-02
depends_on: ["WEB-004"]
related: ["[[WEB-004-design-system-debuttoning]]", "[[scalability-audit-2026-07-01]]"]
---

# WEB-005 — Chat sessions: the model change (infinite window → chat app)

> **Owner:** set by Juan. **Contract owner:** Claude Code.
> **Why:** one infinite chat window is the wrong model. Kochi becomes a chat app:
> multiple chats (one per game review), a sidebar listing previous chats, click to
> reopen and continue.
> **Key fact:** the engine ALREADY persists every conversation and serves
> `GET /conversations/{id}` (the dev Recall panel uses it), and `POST /api/chat`
> threads `conversationId`. Only a "list" is missing — and with no auth system, the
> list lives client-side in v1. **Zero engine changes.**

## The work

### 1. `app/lib/sessionIndex.ts` (new)

localStorage key `kochi:sessions`: array of
`{ conversationId: number, kind: "demo" | "match", label: string, matchId: string | null,
lastSnippet: string, updatedAt: string /* ISO */ }`, capped at 50, most-recent first.
Pure functions `upsertSession` / `listSessions` / `removeSession`, defensive parsing in
the exact style of `chatStorage.ts` (bad JSON → empty list, never throws).

### 2. `useChatSession` additions (`app/hooks/useChatSession.ts`)

- After every successful reply: upsert the index entry from `activeSession` — the label
  already exists (`makeSession` builds "Yone MIDDLE - Loss - 15/11/3") — plus last
  assistant snippet + `conversationId`.
- `startNewChat()`: reset to `starterMessages`, clear `activeSession`. (The `startNew`
  plumbing already exists inside `sendMessage`; this adds the explicit reset affordance
  without requiring a message send.)
- `openSession(entry)`: `fetchConversation(id)` (exists in `chatApi.ts`) →
  `recallMessagesFromConversation()` (exists, used by RecallPanel) → `setMessages` +
  `setActiveSession({kind, label, matchId, conversationId})`. Continuing then flows
  through the existing `buildChatPayload` active-session path unchanged (demo sessions
  re-send `useDemoDigest: true`; match sessions carry `matchId`).

### 3. `components/ChatSidebar.tsx` (new)

Collapsible glass panel (WEB-004 tokens): "New chat" text action on top, session list
below (label + relative time), active session highlighted, per-entry remove on hover
(**removes the index entry only — server rows are never deleted**). Collapsed by
default on mobile (off-canvas). Collapse state remembered in `kochi:sidebar`.

### 4. Migration

First load with no `kochi:sessions`: seed one entry from the existing
`kochi:active-session` / `kochi:messages` so nobody's current chat vanishes. Existing
keys keep their exact semantics (they now mean "the open chat").

## Acceptance criteria

- [ ] Create 3 chats across demo + cached games → all in sidebar with game labels.
- [ ] Refresh → list survives. Open an old chat → full thread renders.
- [ ] Send a follow-up in a reopened chat → response carries the SAME
      `conversation_id` (server-side memory continued, verify in devtools).
- [ ] Pre-ticket localStorage state still loads (WEB-003's compatibility guarantee).
- [ ] New unit tests for `sessionIndex` (parsing, cap, ordering); existing 16 tests
      unmodified. `tsc` clean. CI green.
- [ ] No engine or `app/api/*` changes.

## Out of scope (flag, don't build)

- Server-side conversation list, accounts, cross-device sync — M2+, when auth exists
  the sidebar swaps its data source and the index migrates.
- Deleting conversations server-side. Renaming chats. Search.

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
