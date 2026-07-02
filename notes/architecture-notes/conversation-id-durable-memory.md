---
type: architecture-note
date: 2026-07-01
related-tickets: [[WEB-001]]
related-files: app/api/chat/route.ts, app/page.tsx
status: in-progress
---

# Note: Conversation ID & durable memory

## The design question
WEB-001 requires threading `conversation_id` through the engine so that follow-up questions remember earlier context **without relying on client-side history**.

## Current understanding
- Engine returns `conversation_id` on first request
- If we send it back on follow-ups, engine loads DB history and ignores client `history`
- This survives page refresh = true durable memory

## My concern / thinking
What happens if:
1. User opens two tabs, both with different reviews → two different `conversation_id` values?
2. Do we store `conversation_id` per-review or per-session?
3. If page refresh, do we lose the active conversation state, or do we persist it to localStorage?

The ticket says "store the `conversation_id` per active review and send it on every follow-up" but doesn't clarify the tab/session boundary.

## Proposal
- Store `conversationId` in active-session state (volatile)
- Also stash it to localStorage under a key like `lastConversationId`
- On page load: if there's a `lastConversationId` in localStorage, offer "Continue last review?" or auto-resume in dev mode
- This is backward-safe: engine prefers `conversation_id`, falls back to client `history`

## Questions for team
- [ ] Should consumer mode *remember* conversations across sessions, or treat each page load as a fresh conversation?
- [ ] If auto-resume, should it be visible in consumer mode or silently in the background?

---

*This is my architecture thinking. Ready to build but want alignment first.*
