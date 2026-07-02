---
id: INFRA-001
title: CI — GitHub Actions running engine + web gates on every push
owner: qwen
status: ready
priority: p1
created: 2026-07-01
updated: 2026-07-01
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

## Known risks to check (from the audit — don't fix beyond the minimum)

- `engine/requirements.txt` may not pin pytest / everything the suite imports
  (local venv has more than the file lists). Minimum fix: add missing test deps.
- Tests that touch `engine/fixtures/*.json` — fixtures are gitignored (real player
  data), so CI has an EMPTY fixtures dir. Any test depending on a real fixture must
  be skipped-if-missing or use the demo digest. Report which ones, minimal edits.
- SQLite writes (`kochi.db`) — fine on CI runners, but confirm tests don't assume a
  pre-existing DB.

## Acceptance criteria

- [ ] `.github/workflows/ci.yml` exists; both jobs green on GitHub for this branch.
- [ ] Engine job passes with no secrets configured.
- [ ] A deliberately broken test (try locally, don't push it) fails the run — CI
      actually gates.
- [ ] README gets a one-line CI badge/mention (optional, nice-to-have).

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

- **What I did** —
- **How** —
- **What I touched** —
- **Tests** —
- **Risks / watch-outs** —
- **Verify** —
