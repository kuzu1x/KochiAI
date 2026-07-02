---
id: ENG-001
title: Wire KB retrieval into the coach — RAG goes live
owner: claude
status: in_review
priority: p1
created: 2026-07-02
updated: 2026-07-02
depends_on: []
related: ["[[scalability-audit-2026-07-01]]", "[[mid-passive-wave-freeze]]"]
---

# ENG-001 — Wire KB retrieval into the coach (audit backlog: biggest quality lever)

> **Owner:** Claude Code (engine lane, AGENTS.md §4). **Contract:** KNOWLEDGE_BASE.md §4 —
> the KB is grounding source #2, "ground truth about *what good looks like*."
> **Why:** the entire KB subsystem (`engine/kb/`: cards, embeddings, ingest, store,
> retrieval) exists, is tested, and is called by NOBODY. Cards like
> `mid-passive-wave-freeze` are invisible to the product. This ticket closes the loop:
> digest signals → retrieve cards → inject into the coach's grounded prompt.

## What already exists (verified 2026-07-02 — do not rebuild any of this)

- `kb.retrieval.retrieve(query, *, dimension, role, rank_band, k)` → list of card dicts.
  Missing/empty index returns `[]` — wiring is safe before any cards are ingested.
- `kb.store._matches` treats `role: any` / `dimension: any` as wildcards, so universal
  cards survive a `role="mid"` filter. Filters with `None`/empty values are ignored.
- `python -m kb.ingest` builds `engine/kb_index.json` (gitignored, derived) from repo-root
  `kb/`. Idempotent. Embedder selection is offline-first (`COACH_DISABLE_LLM=1` or no
  `GEMINI_API_KEY` → deterministic HashingEmbedder; key present → Gemini embeddings).
  The store records which embedder built the index and retrieval warns on mismatch.
- Coach prompt assembly: `coach.run_conversation` (API path) and `coach.run_session`
  (script path) build `grounded_system` = SYSTEM_PROMPT + context block + digest brief.

## The work

### 1. Query builder — `_kb_query(digest, message) -> str` in `coach.py`

Compose the retrieval query from the same signals card authors write `Retrieve on:` lines
against (kb/README.md), so lexical overlap works even on the HashingEmbedder:

- champion, role, win/loss;
- lane diffs at 10/15 where present — include the words "behind"/"ahead" (cards key on
  "cs_diff/gold_diff at 10–15 while behind");
- pattern block: repeat killer (champion + count), post-kill death count, top death zone,
  deaths-in-enemy-territory %, max streak lost;
- the player's latest message verbatim (it carries "can't farm", "hard counter", …).

### 2. Role mapping

Riot digest roles → card `role` vocabulary: `TOP→top, JUNGLE→jungle, MIDDLE→mid,
BOTTOM→adc, UTILITY→support` (fall back to no role filter on anything unexpected).
`rank_band="iron-gold"` hardcoded for v0.1 (the whole corpus is iron-gold).
**No `dimension` filter in v1** — diagnosis happens inside the LLM turn; a pre-classifier
would mean a second model call. Semantic match + role filter is the v1 bet.

### 3. Injection — new block in the grounded prompt

In `run_conversation` AND `run_session`, after the digest block, when `retrieve()`
returns ≥1 hit (k=3):

```
--- COACH'S PLAYBOOK (retrieved coaching knowledge) ---
General knowledge about what GOOD looks like for patterns present in this game.
This is NOT data about this player. If a card conflicts with the digest, the
digest wins. Fold this into your own voice — never cite cards, ids, or "my
playbook" to the player.
```

then each card as `## {title}` + body. Zero hits → no block at all, prompt is
byte-identical to today (this is the safety property; keep it true).

### 4. Ops note (document, don't over-build)

Re-ingest after editing cards: `python -m kb.ingest` (needs `GEMINI_API_KEY` in prod so
index+query embedders match; hashing for offline dev). Add one line to `kb/README.md`.
NO auto-ingest-on-startup this ticket — retrieval's empty-index fallback already makes
cold starts safe.

## Acceptance criteria

- [x] With an ingested index (hashing, tmp dir — same fixture pattern as `test_kb.py`),
      the system prompt handed to the provider contains the PLAYBOOK block with the
      expected card for a digest whose patterns match it. (Capture via a fake
      `LLMProvider` that records `system`; no network.) — `test_coach.py::
      test_playbook_block_injected_when_kb_has_matching_card`.
- [x] With no index: system prompt is byte-identical to pre-ticket output. Regression
      test proves the no-KB path is unchanged. — `test_coach.py::
      test_no_index_system_prompt_is_byte_identical_to_pre_retrieval`.
- [x] Role mapping test: MIDDLE digest retrieves `role: mid` and `role: any` cards, not
      `role: adc`. — `test_coach.py::test_role_mapping_retrieves_mid_and_any_not_adc`
      (+ `test_kb_role_mapping_table` for the full TOP/JUNGLE/MIDDLE/BOTTOM/UTILITY map).
- [x] `pytest` green in `engine/` (25 existing + 4 new = 29). `COACH_DISABLE_LLM=1`,
      offline. CI stays green (unaffected — no web files touched).
- [x] Manual smoke: ingested the real `kb/` (9 cards, hashing embedder), ran the coach
      (via a scratch script equivalent to `run_coaching_session.py`, using the real
      Claude key already in `engine/.env`) on the demo digest. 3 cards retrieved
      (minimap-glance, overstaying-after-kills, mid-wave-freeze — all `role: mid`/`any`,
      none `role: adc`/etc.), all lexically matched to the digest's repeat-killer /
      post-kill-death / enemy-territory patterns. The reply talked about resetting after
      kills and reading the map without naming a card, "playbook," or citing an id —
      grounding discipline held.
- [x] KNOWLEDGE_BASE.md gets a one-line status note: retrieval wired (date). No API
      shape / digest schema changes → no ARCHITECTURE.md change expected; if one becomes
      necessary, same-commit rule applies (AGENTS.md §2). — confirmed no contract touched.

## Out of scope (flag, don't build)

- Tier-gated retrieval depth (KNOWLEDGE_BASE §6) — v1 retrieves the same k for all tiers.
- Dimension pre-classification (two-pass) and Gemini google-grounding (§4, billed).
- KB card linter (separate ticket, good Qwen fit), auto-ingest on startup, pgvector.
- Writing new cards.

## Process requirements

1. `status: in_progress` → `in_review` + completion report (AGENTS.md §6).
2. Tree left uncommitted for the gate. Juan flips `done` after the manual smoke.

---

## Completion report (append when moving to in_review — AGENTS.md §6)

- **What I did** — Wired the existing (already-built, already-tested) KB retrieval
  subsystem into the coach. Every coaching turn now retrieves up to 3 relevant KB cards
  from the digest's own signals and folds them into the system prompt as a "playbook"
  the model reasons over but never cites. Before this, `kb/retrieval.py` existed, was
  tested, and was called by nobody — the cards Juan writes had zero effect on real
  coaching. That loop is now closed.
- **How** — Added three private helpers to `coach.py`: `_kb_role()` maps the Riot digest
  role vocabulary (TOP/JUNGLE/MIDDLE/BOTTOM/UTILITY) to the KB's (top/jungle/mid/adc/
  support), falling back to no role filter on anything unexpected. `_kb_query()` builds
  the retrieval query from the same signals card authors write "Retrieve on:" lines
  against: champion, role, win/loss, lane cs/gold diffs at 10/15 (tagged "ahead"/
  "behind" so it matches card language), the repeat-killer pattern, post-kill death
  count, the worst death zone, enemy-territory death %, max streak lost, and the
  player's own message verbatim. `_playbook_block()` calls `kb.retrieval.retrieve(...,
  rank_band="iron-gold", k=3)` and renders a "COACH'S PLAYBOOK" header + each card as
  `## {title}` + body — or `""` on zero hits. Both `run_session` and `run_conversation`
  append this block to the system prompt they hand the LLM (never to the user message),
  right after the existing grounding content, only when it's non-empty — so a missing or
  empty index leaves the prompt byte-identical to before this ticket. No dimension
  filter (v1 bet, per spec — semantic match + role filter only; a pre-classifier would
  cost a second model call).
- **What I touched** — `engine/coach.py` (the wiring); new `engine/test_coach.py` (4
  tests); one-line status notes in `KNOWLEDGE_BASE.md` §4 and an ops note in
  `kb/README.md` about re-running `python -m kb.ingest` after editing cards. Nothing in
  `ARCHITECTURE.md` — no digest schema, API shape, or tier boundary changed.
- **Tests** — `pytest -q` in `engine/`: **29 passed** (25 pre-existing + 4 new), fully
  offline (`COACH_DISABLE_LLM=1`, HashingEmbedder, no network). New tests: (1) a card
  matching the demo digest's patterns shows up in the system prompt for both
  `run_session` and `run_conversation`; (2) with no KB index, the system prompt is
  byte-identical to a hand-reconstructed pre-ticket expected string (regression proof of
  the safety property); (3) role mapping — a `role: mid` and a `role: any` card both
  retrieve for a MIDDLE-role digest, a `role: adc` card does not; (4) the full
  TOP/JUNGLE/MIDDLE/BOTTOM/UTILITY → top/jungle/mid/adc/support table, plus the
  unmapped-role fallback. Manual smoke (not in the suite): ingested the real `kb/` (9
  cards, forced hashing embedder), ran the coach on `DEMO_DIGEST` with a real Claude
  call — 3 relevant cards retrieved, reply reflected their content (resetting after
  kills, minimap discipline) in the coach's own voice with no citation. Web gates
  untouched (no `app/` changes) — not re-run.
- **Risks / watch-outs** — (1) **Found, not fixed, out of scope**: the real
  `GeminiEmbedder` is currently broken — `google.genai` 404s on
  `models/text-embedding-004` ("not found for API version v1beta"), so prod-mode
  ingestion (`GEMINI_API_KEY` set, no `KB_EMBEDDER=hashing` override) will fail today.
  This predates this ticket and isn't part of its scope (`ARCHITECTURE.md`/embedder
  config, not retrieval wiring) — flagging for a follow-up ticket since it blocks
  real (non-hashing) retrieval quality in prod until fixed. (2) `engine/kb_index.json`
  now exists on disk (gitignored, derived) from the manual-smoke ingest — harmless, and
  matches the product's actual post-ticket state (cards should be live), but future devs
  should `python -m kb.ingest` again after pulling if they want a fresh index. (3) No
  dimension filter in v1 (by design, per ticket) means retrieval leans entirely on
  role + semantic/lexical match — if card volume grows a lot before a dimension
  pre-classifier lands, off-target retrievals become more likely; not a concern at the
  current ~9-card corpus.
- **Verify** — `cd engine && .venv\Scripts\python -m pytest -q` → 29 passed. To see the
  live effect: `set COACH_DISABLE_LLM=1 && python -m kb.ingest` (offline hashing
  ingest) from `engine/`, then run a coaching session against `DEMO_DIGEST` (e.g. via
  `scripts/run_coaching_session.py` with a fixture, or `coach.run_session(DEMO_DIGEST,
  llm)` directly) and confirm the system prompt contains a "COACH'S PLAYBOOK" section
  and the reply's advice lines up with an ingested card without naming it.

---

## Review — Claude Code, 2026-07-02 (gate pass)

**Verdict: approved with one reviewer fix applied at the gate.** (Executed by Sonnet 5;
ticket owner claude — engine lane.) Implementation is faithful to the spec: query builder
speaks the cards' `Retrieve on:` vocabulary, role map + unmapped fallback correct,
`## {c['text']}` is a smart reuse of `Record.text`'s `{title}\n\n{body}` shape, and the
byte-identical no-index regression test hand-reconstructs the pre-ticket prompt — the
safety property is *proven*, not asserted. Gates re-run independently: 29/29 before my
fix, docs notes in place, scope clean (no contract files touched).

**Reviewer fix (applied directly — one guard + one test, now 30/30):** retrieval was
unguarded, so in prod (`GEMINI_API_KEY` set) a failing embedder call — network, quota,
key — would crash the whole coaching turn. The safety property held for a *missing
index* but not a *failing embedder*. `_playbook_block` now catches, logs a warning, and
degrades to the no-playbook prompt; `test_retrieval_failure_degrades_to_no_playbook`
locks it in. The KB can now never break coaching, full stop.

**Follow-up filed:** [[ENG-002-fix-gemini-embedder]] — the pre-existing
`text-embedding-004` 404 found during the manual smoke. Until it's fixed, prod retrieval
quality is capped at the hashing embedder (lexical overlap), which the cards' `Retrieve
on:` lines were deliberately written to serve — so RAG is live and useful today, just
not yet semantic.

**Remaining for Juan:** manual smoke per **Verify**, then flip `status: done`.
