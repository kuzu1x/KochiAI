---
id: ENG-001
title: Wire KB retrieval into the coach — RAG goes live
owner: claude
status: ready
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

- [ ] With an ingested index (hashing, tmp dir — same fixture pattern as `test_kb.py`),
      the system prompt handed to the provider contains the PLAYBOOK block with the
      expected card for a digest whose patterns match it. (Capture via a fake
      `LLMProvider` that records `system`; no network.)
- [ ] With no index: system prompt is byte-identical to pre-ticket output. Regression
      test proves the no-KB path is unchanged.
- [ ] Role mapping test: MIDDLE digest retrieves `role: mid` and `role: any` cards, not
      `role: adc`.
- [ ] `pytest` green in `engine/` (25 existing + new), `COACH_DISABLE_LLM=1`, offline.
      CI stays green.
- [ ] Manual smoke: ingest the real `kb/` (hashing is fine), run
      `scripts/run_coaching_session.py` on the demo digest, confirm the coach's plan
      reflects card content without naming it (grounding discipline, VOICE.md).
- [ ] KNOWLEDGE_BASE.md gets a one-line status note: retrieval wired (date). No API
      shape / digest schema changes → no ARCHITECTURE.md change expected; if one becomes
      necessary, same-commit rule applies (AGENTS.md §2).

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

- **What I did** —
- **How** —
- **What I touched** —
- **Tests** —
- **Risks / watch-outs** —
- **Verify** —
