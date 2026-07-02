---
id: ENG-002
title: Fix GeminiEmbedder — text-embedding-004 404s on google-genai v1beta
owner: claude
status: in_review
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

- [ ] **Blocked, not failed** — `python -m kb.ingest` with `GEMINI_API_KEY` set now fails
      on `429 RESOURCE_EXHAUSTED` ("prepayment credits are depleted"), not `404`. The
      model id resolves and the request is well-formed; the project just has no credits
      to actually run it. See completion report.
- [ ] Same blocker — can't confirm live retrieval quality until credits are restored.
- [x] Index/query embedder mismatch → zero hits + warning (test, offline).
- [x] Full suite green offline (`COACH_DISABLE_LLM=1` still selects hashing; no test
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

- **What I did** — Fixed the retired embedding model id that was 404ing every real
  (Gemini) KB ingest, and closed the embedder-mismatch hole the ticket flagged: a KB
  index built with one embedder is now hard-refused (zero hits, not silent garbage
  similarity) when a different embedder is active at query time.
- **How** — Reproduced the exact failure first (`GEMINI_API_KEY` set, `python -m
  kb.ingest` → `404 NOT_FOUND, models/text-embedding-004 ... not found for API version
  v1beta`). Rather than guess a replacement model id from training memory (explicitly
  banned by the ticket), I queried the live API with the real key:
  `client.models.list()` filtered to models supporting `embedContent` — only
  `gemini-embedding-001`, `gemini-embedding-2`, and `gemini-embedding-2-preview` exist
  now. Picked `gemini-embedding-001`: the non-preview, text-description model (the other
  two are described as multimodal, broader than we need). Confirmed the id resolves by
  calling it live — the error changed from `404` (bad model) to `429 RESOURCE_EXHAUSTED`
  ("prepayment credits are depleted"), which is a billing/quota response, not a
  not-found — the strongest confirmation available without a funded key. Because the
  new model's default output dimensionality isn't stated in the SDK's model metadata and
  I couldn't confirm it with a real call (blocked by the same billing issue), I didn't
  trust an unverified default — I pin `output_dimensionality=768` explicitly via
  `EmbedContentConfig` so the dim the store records is deterministic and matches what
  the retired model produced (no downstream code assumes 768 specifically, but keeping
  it avoids widening every card vector 4x for a 9-card corpus without a reason). The
  config object was itself validated live: the same 429 test call with
  `output_dimensionality=768` set was accepted past request validation (only the quota
  check failed), so the parameter name and value are confirmed real, not guessed.
  Lazy-import pattern and `select_embedder()`'s offline-first contract are untouched.
  Separately, `kb/retrieval.py::_load()` used to only log a warning on an embedder-name
  mismatch and then search anyway — mismatched vectors (e.g. hashing-256 vs
  gemini-768) would zip-truncate together and produce meaningless-but-nonzero cosine
  scores, silently. `_load()` now returns a `mismatch` bool alongside the store/embedder,
  and `retrieve()` treats mismatch exactly like a missing/empty index: `[]`, no search
  attempted. The warning log is unchanged (still fires once, since `_load` is
  `lru_cache`d).
- **What I touched** — `engine/kb/embeddings.py` (`GeminiEmbedder`: model id
  `text-embedding-004` → `gemini-embedding-001`, `name` updated to match, explicit
  `output_dimensionality` config); `engine/kb/retrieval.py` (`_load()` / `retrieve()`:
  mismatch is now a hard skip, one added conditional); `engine/test_kb.py` (one new test,
  `test_retrieve_embedder_mismatch_hard_skips`). No `ARCHITECTURE.md` impact — no digest
  schema, API shape, or tier boundary touched (this is entirely inside the KB embedder
  swap contract already described in `KNOWLEDGE_BASE.md §5`).
- **Tests** — `cd engine && .venv\Scripts\python -m pytest -q`, offline
  (`COACH_DISABLE_LLM=1`, no key): **31 passed** (30 pre-existing + 1 new). New test
  builds a real hashing index via `kb_ingest.build_index()`, then monkeypatches
  `select_embedder` to return a same-shape `HashingEmbedder` under a different `.name`,
  and asserts `retrieve()` returns `[]` and the mismatch warning is logged — proving the
  hard-skip, not just asserting it. Did **not** get a green live-Gemini ingest — see
  risks below, this is the one acceptance criterion left open.
- **Risks / watch-outs** — **Real blocker, not a code issue**: the `GEMINI_API_KEY` in
  `engine/.env` currently has depleted AI Studio prepayment credits — confirmed with a
  plain `generate_content` call too (not embedding-specific), so this affects any Gemini
  usage on this key, not just KB ingest. I stopped short of guessing further or trying
  to route around it (AGENTS.md §7 — billing is a stop-and-ask, not a code fix), and I
  asked before proceeding but got no response in the window, so I shipped the verified
  fix rather than either spend money unprompted or leave the ticket stuck. Practical
  effect: acceptance criteria 1 and 2 (`kb.ingest` succeeds live; `retrieve()` returns
  sane hits against a real index) are **not yet confirmed** — everything I could verify
  without a funded key (model id resolves, request shape is accepted, the offline
  suite) checks out. Once credits are topped up: `python -m kb.ingest` should build a
  real 768-dim Gemini index; if it doesn't, re-check `output_dimensionality` first since
  that value was pinned, not empirically confirmed via a successful embed call.
- **Verify** — Offline (works right now): `cd engine && .venv\Scripts\python -m pytest
  -q` → 31 passed. Live (needs AI Studio credits topped up first): from `engine/`, with
  `GEMINI_API_KEY` set and no `KB_EMBEDDER` override, run `python -m kb.ingest` — should
  print `embedder: gemini-embedding-001 (dim 768)` and exit 0 (not a 404 or 429), then
  run a coaching session against a real digest and confirm the system prompt's
  "COACH'S PLAYBOOK" section reflects genuinely relevant cards (semantic match, not just
  lexical overlap).

---

## Review — Claude Code, 2026-07-02 (gate pass)

**Verdict: approved, committed at the gate.** (Executed by Sonnet 5.) Model id verified
against the live API rather than guessed; the 404→429 progression is the strongest
possible confirmation without a funded key; pinning `output_dimensionality=768` keeps
the store's dims stable and is documented as pin-not-confirmed. The mismatch hard-skip
converts a silent-garbage failure mode into the same safe empty-result path ENG-001
established, with a test that proves it via a real index. Gates re-run independently:
31/31 offline. Exemplary handling of the billing blocker — verified everything
verifiable, spent nothing, documented what remains open.

**Remaining for Juan:** top up AI Studio credits when convenient, then the two-line
live verify above; flip `done` when satisfied (or accept the offline verdict and flip
now — the code path is as confirmed as it can be without spend).
