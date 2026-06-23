# TASKS.md — live project state

> The working memory between agent sessions. **Read this first; update it last.**
> Git is the version history (every change is a commit — that's the changelog).
> This file is the human-readable "what's happening right now."

---

## NOW (in progress)
- **Gemini comparison pending** — Claude passed M1. Gemini key needs billing enabled
  (free tier limit=0). Swap in a valid AIza... key from aistudio.google.com to run compare.
- **Task 4: Scaffolding** — DB, auth, minimal chat window, caching, quotas.
  - Codex added a minimal Next.js chat prototype: sakura/black `Ask Kochi` UI, a local
    post-game mock coaching API, and tests for the prototype response boundaries.
  - Codex wired the first web → engine bridge: Next.js `/api/chat` proxies to FastAPI
    `/coach`; `ARCHITECTURE.md §9.1` documents the bridge.
  - **Engine API layer built (Claude Code):** `engine/api.py` + `engine/coaching_service.py`.
    Routes: `/health`, `/matches`, `/coach`, `/coach/ask` (multi-turn Q&A), `/coach/analyze`
    (real game by Riot ID, cache-reusing). Provider selection + LLM-or-fallback in the
    service layer; LLM errors surface as 502 (not silent fallback) for honest model eval.
    `ARCHITECTURE.md §9.1` updated with the new routes. Tests: `engine/test_api.py` (8, green).
    Verified live on :8000 with real Claude — `/coach`, `/coach/ask`, `/coach/analyze` all good.
  - **Frontend connected to Claude's API layer (Codex):** source selector for demo/cached/Riot ID,
    `GET /api/matches` proxy, `/api/chat` routing to `/coach`, `/coach/ask`, and `/coach/analyze`,
    active match context for follow-up questions, and visible engine errors for Riot/provider debugging.
  - **Run the engine:** `cd engine && .venv\Scripts\python -m uvicorn api:app --reload --port 8000`
  - NEXT for iteration: DB-backed conversations/memory, quota enforcement, then the Gemini
    A/B once credits land.

## NEXT (the build order — validate the coach before plumbing around it)
1. ~~**Riot pull**~~ DONE — fixtures saved, `engine/riot_service.py` live.
2. ~~**Match Digest**~~ DONE — `engine/digest_extractor.py` + `ARCHITECTURE.md §6.1` schema.
   Digest: `fixtures/LA1_1727862621_digest.json`.
3. ~~**Test the coaching loop, NO UI**~~ DONE — M1 **PASSED** (Claude). Gemini pending key fix.
4. **Scaffolding (only after #3 is good)** — DB, auth, minimal chat window, caching, quotas.
5. **(M2)** marketing page, RSO login, production-key application.

## DONE
- Contract docs: `ARCHITECTURE.md`, `AGENTS.md`, `VOICE.md`, `KNOWLEDGE_BASE.md`.
- Stack locked: Next.js/TS web + Python/FastAPI engine. Two agents (Claude Code = engine, Codex = web).
- Scope locked: Iron–Gold, post-game only, prototype on the Riot dev key.
- **Task 1: Riot pull** — `engine/riot_service.py`, `engine/scripts/pull_game.py`.
  Account: Alvarez#stbc (la1). Fixture: `LA1_1727862621` (Yone mid, LOSS).
- **Task 2: Match Digest** — `engine/digest_extractor.py`, `engine/scripts/build_digest.py`.
  Schema v1.0 documented in `ARCHITECTURE.md §6.1`. Digest saved to fixtures.
- **Task 3: Coaching loop** — `engine/coach.py`, `engine/providers/claude_provider.py`,
  `engine/scripts/compare_providers.py`. Claude M1 **PASSED** — diagnosis was specific,
  evidence-cited, persona-accurate. Gemini pending valid key.

---

## M1 GATE (the finish line — don't live past it)
M1 passes when **a real player says the diagnosis was sharper and more specific than a general
chatbot would give.** Refine the coach only enough to clear that, then move to M2. The coach keeps
improving forever — it just stops being the thing that gates progress.
