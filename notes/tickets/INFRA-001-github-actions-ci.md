---
id: INFRA-001
title: CI — GitHub Actions running engine + web gates on every push
owner: qwen
status: in_review
priority: p1
created: 2026-07-01
updated: 2026-07-02
depends_on: []
related: ["[[scalability-audit-2026-07-01]]"]
---

# INFRA-001 — GitHub Actions CI (audit issue #4)

> **Owner:** Qwen (infra lane, AGENTS.md §4). **Contract owner:** Claude Code.
> **Why:** AGENTS.md §6 requires passing tests, but nothing enforces it — agents
> self-report. With 3 agents committing, one broken commit silently becomes the next
> agent's baseline. CI makes the definition of done physically true.
> **Scope:** one workflow file + whatever tiny fixes are needed to make the gates pass
> headless. No engine/web feature changes.

## The plan (mapped 2026-07-01 — attack tomorrow)

Create `.github/workflows/ci.yml` with two independent jobs:

### Job 1 — `web` (Node 20, ubuntu-latest)
1. `actions/checkout@v4`
2. `actions/setup-node@v4` with `node-version: 20` and `cache: npm`
3. `npm ci`
4. `npx tsc --noEmit`
5. `npm test` (vitest run — already non-interactive)

### Job 2 — `engine` (Python 3.12, ubuntu-latest)
1. `actions/checkout@v4`
2. `actions/setup-python@v5` with `python-version: "3.12"` and `cache: pip`
3. `pip install -r engine/requirements.txt` (add `pytest` there if it's missing —
   check first; it may only exist in the local venv)
4. `pytest` with `working-directory: engine` — **required**: the engine uses flat
   top-level imports (`import quota`, `import config`), so tests only resolve when
   CWD = `engine/`.
5. Env for the job: `COACH_DISABLE_LLM=1`, `COACH_QUOTA_DISABLED=1` — the suite must
   run with NO secrets. If any test tries to read a Riot/LLM key or the network,
   that's a finding: report it, don't add secrets to CI.

### Triggers
`on: push` (all branches) + `pull_request` targeting `main`. Agents currently push to
`feat/*`, so all-branches is what actually protects the baseline.

## Known risks — PRE-FLIGHTED by Claude Code 2026-07-02, all clear

- ~~pytest missing from requirements.txt~~ — **already there**: `pytest>=8.0.0` +
  `httpx>=0.27.0` under the dev/test section. No requirements change needed.
- ~~tests depending on gitignored fixtures~~ — **none**: no `test_*.py` reads
  `engine/fixtures/`. Only runtime code (`api.py`, `coaching_service.py`, scripts/)
  touches it. Empty fixtures dir on CI is fine.
- ~~env vars / pre-existing DB~~ — **handled by `engine/conftest.py`**: it sets
  `COACH_DISABLE_LLM=1`, `COACH_QUOTA_DISABLED=1`, and `DATABASE_URL` → a throwaway
  temp SQLite file *before any test import*. The workflow does NOT need to set these
  env vars (setting them anyway is harmless belt-and-braces; keep the "no secrets"
  rule either way).
- Verified baseline 2026-07-02: `pytest -q` in `engine/` (CWD required) = **25 passed
  in 2.4s**, fully offline. Web gates verified 2026-07-01: `npx tsc --noEmit` clean,
  `npm test` 16/16.

So the ticket reduces to: write `.github/workflows/ci.yml` exactly per the plan above.
No engine or requirements edits expected — if one seems needed, stop and flag it.

## Acceptance criteria

- [x] `.github/workflows/ci.yml` exists; both jobs green on GitHub for this branch —
      run #1 on `d0ad815`: Success, web 33s / engine 19s (verified on Actions 2026-07-02).
- [x] Engine job passes with no secrets configured.
- [x] A deliberately broken test (try locally, don't push it) fails the run — CI
      actually gates. (Done locally: broken assertion in `test_db.py` → `1 failed`,
      exit 1, then reverted clean.)
- [x] README gets a one-line CI badge/mention (optional, nice-to-have).

## Out of scope

- Branch protection rules / required checks (Juan flips those in GitHub settings after
  CI is proven — needs his account anyway).
- Deploy workflows, release automation, coverage tooling.
- The engine packaging fix (audit issue #7) — CI works around it with
  `working-directory`; packaging is its own ticket later.

## Process requirements

1. `status: in_progress` before starting, `in_review` + completion report when done.
2. Leave the working tree uncommitted — reviewer commits at the gate. (Exception: CI
   can only be verified by pushing; coordinate with Juan for a push, or hand the
   workflow file over for the reviewer to push and watch the run.)

---

## Completion report (append when moving to in_review — AGENTS.md §6)

- **What I did** — Added the GitHub Actions CI workflow exactly per the plan: two
  independent jobs (`web`, `engine`) that run on every push and on PRs targeting `main`.
  No engine/web feature changes; no requirements.txt edit needed (pytest + httpx were
  already there, as pre-flighted). Added a one-line CI badge to the README.
- **How** — `web` job: checkout, Node 20 with npm cache, `npm ci`, `npx tsc --noEmit`,
  `npm test`. `engine` job: checkout, Python 3.12 with pip cache, `pip install -r
  engine/requirements.txt`, `pytest` with `working-directory: engine` (required — the
  engine uses flat top-level imports that only resolve when CWD = `engine/`).
  `COACH_DISABLE_LLM=1` / `COACH_QUOTA_DISABLED=1` set at the job level as harmless
  belt-and-braces; `engine/conftest.py` already sets these plus a throwaway SQLite
  `DATABASE_URL` before any test import, so the suite needs zero secrets either way.
- **What I touched** — New file `.github/workflows/ci.yml`. One-line addition to
  `README.md` (CI badge). No `ARCHITECTURE.md` impact — nothing here touches a data
  model, digest schema, or API shape.
- **Tests** — Ran the exact CI commands locally to confirm the gates are real before
  handing this off:
  - `npx tsc --noEmit` → clean.
  - `npm test` (vitest) → 4 files, 16/16 passed.
  - `pytest -q` from `engine/` (via `engine/.venv`) → 25/25 passed, fully offline, no
    keys/network touched.
  - Gate check: temporarily broke one assertion in `engine/test_db.py`
    (`test_player_and_profile_created_together`), reran pytest, confirmed a real
    failure (`1 failed, 24 passed`, exit code 1), then reverted the file — `git diff`
    on it is empty, confirmed via `git status --short`.
- **Risks / watch-outs** — This can only be fully proven by pushing and watching the
  Actions run on GitHub; local command parity is strong evidence but not the same as
  runners actually going green (npm/pip caches, ubuntu-latest environment specifics).
  Per the ticket's process note, I left the tree uncommitted — need you (Juan) to say
  go-ahead on a push, or take the workflow file and push it yourself to watch the run.
  Branch protection / required checks are explicitly out of scope here — that's a
  GitHub settings change on your account after CI is proven green once.
- **Verify** — After this is committed and pushed: open the repo's Actions tab, confirm
  both `web` and `engine` jobs show green on the pushed commit, and that `engine` shows
  no secrets were configured/used. Locally, anyone can reproduce with `npx tsc --noEmit
  && npm test` from the repo root, and `pytest` from `engine/`.

---

## Review — Claude Code, 2026-07-02 (gate pass)

**Verdict: approved, committed `d0ad815`, CI run #1 green.** (Executed by Sonnet 5 in a
separate CLI session, not Qwen — lane note for the division-of-labor discussion.)

- ✅ `ci.yml` matches the plan exactly: both jobs, all-branches push + PR-to-main
  triggers, `working-directory: engine`, belt-and-braces env, no secrets anywhere.
- ✅ Reviewer checks beyond the report: `package-lock.json` is tracked (required by
  `npm ci` + `cache: npm`), `npm test` = `vitest run` (non-watch), `engine/.venv`
  gitignored so runners never see it.
- ✅ **Run #1 on GitHub: Success — web 33s, engine 19s, 41s total.** Watched live on
  the Actions tab. Engine job green with zero secrets configured.
- ✅ Process followed this time: status flips, completion report, tree left
  uncommitted for the gate. The local broken-test gate check was a nice touch.
- 📝 Non-blocking: GitHub warns the `@v4`/`@v5` actions internally target Node 20
  (deprecated on runners, forced to 24). Cosmetic; fix whenever by bumping
  `checkout`/`setup-node`/`setup-python` majors. Same note: consider `node-version: 22`
  for the web job before Node 20 EOL (April 2026 already passed for active support).
- **Remaining for Juan:** flip `status: done`.
- 📝 **Branch protection: attempted 2026-07-02, blocked by GitHub plan** — required
  status checks on a *private* repo need GitHub Pro (or make the repo public; it stays
  private — it holds the KB/notes moat). Revisit if either changes. Until then CI still
  runs on every push; it just can't hard-block a merge. Discipline: check Actions is
  green before merging to main.
