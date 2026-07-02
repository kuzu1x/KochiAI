---
id: ENG-002
title: Fix GeminiEmbedder — text-embedding-004 404s on google-genai v1beta
owner: claude
status: ready
priority: p2
created: 2026-07-02
updated: 2026-07-02
depends_on: ["ENG-001"]
related: ["[[ENG-001-wire-kb-retrieval-into-coach]]"]
---

# ENG-002 — Fix the real (Gemini) KB embedder

> **Owner:** Claude Code (engine lane). Found during ENG-001's manual smoke, pre-existing.
> **Why:** `kb/embeddings.py::GeminiEmbedder` calls `models/text-embedding-004`, which the
> current `google.genai` SDK 404s ("not found for API version v1beta"). Consequence: with
> `GEMINI_API_KEY` set and no `KB_EMBEDDER=hashing` override, `python -m kb.ingest`
> fails — prod retrieval is capped at the deterministic HashingEmbedder (lexical overlap).
> RAG still works today (cards' `Retrieve on:` lines are written for lexical match), but
> the semantic upgrade is blocked until this lands.

## The work

1. Reproduce: `GEMINI_API_KEY` set, run `python -m kb.ingest` → capture the exact error.
2. Identify the correct current embedding model / API call for the installed
   `google-genai` version (likely a newer model id, e.g. the `gemini-embedding` family,
   or an API-version/config change — check the SDK's own docs for the pinned version in
   `engine/requirements.txt`; do NOT guess from memory).
3. Update `GeminiEmbedder` (model id, `name`, `dim` — dim MUST match reality; the store
   records it). Keep the lazy import and the offline-first `select_embedder()` contract.
4. Re-ingest the real `kb/` with the fixed embedder; confirm retrieval returns sane
   hits for a demo-digest query.
5. **Embedder-mismatch guard note:** the store warns on name mismatch but still
   searches; hashing-256 vs gemini-768 vectors zip-truncate into garbage similarity
   silently. While in here, make the mismatch a hard skip (return no hits + the
   warning) — one conditional in `kb/retrieval.py`. Test it.

## Acceptance criteria

- [ ] `python -m kb.ingest` succeeds with `GEMINI_API_KEY` set (no hashing override).
- [ ] `retrieve()` on the rebuilt index returns relevant cards for a digest-shaped query.
- [ ] Index/query embedder mismatch → zero hits + warning (test, offline).
- [ ] Full suite green offline (`COACH_DISABLE_LLM=1` still selects hashing; no test
      needs a key). CI stays green.

## Out of scope

- Switching embedding providers (Anthropic/OpenAI/local) — Gemini is the ARCHITECTURE
  §/KNOWLEDGE_BASE §5 choice for now.
- Retrieval quality tuning, dimension pre-classifier, card work.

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
