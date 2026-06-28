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
  - **Compound-AI reframing (Claude Code):** reviewed Juan's "Architecture Blueprint" PDF
    (`other resources/`). Verdict: validates our direction, no restructuring. Added
    `ARCHITECTURE.md §6.2` (logical brain / talking brain + 4 phases of intelligence) and
    extended §7 data model. Decisions: one DB (not three), defer Shadow LLM, keep our
    RiotService over riotwatcher, store data ML-ready now. See memory `compound-ai-direction`.
  - **Persistence layer built (Claude Code):** `engine/db/` — SQLAlchemy models
    (`Player`, `PlayerProfile` = persisted Leak Profile + Coach's Notebook, `MatchDigest`,
    `Conversation`, `Message`, `Goal`), `session.py` (DATABASE_URL → SQLite local / Postgres prod),
    `repository.py` helpers.
  - **Voice rebalanced (Claude Code):** `coach.py` system prompt — warmth/humor now REQUIRED,
    "no flattery ≠ no warmth", removed the terseness over-emphasis. Verified live: warmer,
    funnier, lands on a warm closing line, still honest + one-plan.
  - **Persistence wired into the API (Claude Code):** every coaching call writes through
    (player + digest + messages); optional `conversation_id` gives **server-side memory**
    (history loads from DB, not the browser). All best-effort — DB failure never blocks a reply.
    `ARCHITECTURE.md §9.1` updated. Tests: `engine/test_db.py` + `engine/test_api.py` (16, green,
    shared `conftest.py`). Verified live with real Claude: follow-up via `conversation_id` alone
    (no client history) kept full continuity.
  - NEXT (Claude/engine): multi-game cold-start (~10–20 games → baseline `PlayerProfile`),
    then memory injection (load profile/open goals into the prompt; check if last goal improved).
  - **Virtualized chat window (Codex):** added `components/VirtualChat.tsx` with `react-window`
    row virtualization, sticky header/footer layout, lock-to-bottom behavior, dev/consumer row
    chrome, and a focused render-subset test. No engine or API contract change.
  - **Consumer UI v0.1.1 pass (Codex):** implemented `tickets/web-001-dev-consumer-modes.md`
    plus Juan's `other resources/codex_UI_v0_1_1.md` direction: durable `conversation_id`
    pass-through, local visible-chat/session restore, non-destructive dev source tabs,
    Enter-to-send, consumer/dev chrome split, compact dev controls, first-load horizontal
    Ask Kochi intro, shared `app/style-tokens.css`, deeper chat gradients, and ambient sakura
    leaves. No engine or architecture contract change. Checks: `npm run typecheck`, `npm test`,
    `npm run build`; local web server returned HTTP 200. In-app browser automation timed out
    while reading page state, so Juan should visually review the running UI at :3000.
  - **Consumer UI follow-up polish (Codex):** removed the circular brand mark behind the
    Consumer/Dev toggle, rebuilt the intro shine as text-clipped pink letter illumination
    with a moving soft halo instead of a rectangular sweep, and deepened the composer/input
    area with layered gradients, inset shadows, and richer send-button states. No contract
    change. Checks: `npm run typecheck`, `npm test`, `npm run build`.
  - **WEB-002 tier wiring + dev-start hardening (Codex):** read Claude's new engine
    contract/ticket, wired `tier` through the Next.js chat bridge, added a dev-only
    Tier 1 / Tier 2 toggle, and kept consumer mode locked to `tier: 1`. Diagnosed slow
    loads/no-CSS restarts as dev-cache churn from scripts deleting `.next`; web/full
    scripts now keep the cache by default and only clean with `--clean`, while engine
    reload can be disabled with `--no-reload`. Intro overlay now shows once per tab
    session and runs shorter. No engine or architecture contract change. Checks:
    `npm run typecheck`, `npm test`, `npm run build`; live dev CSS returned HTTP 200.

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
