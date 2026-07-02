---
id: INFRA-002
title: stop-kochi.cmd — kill orphaned dev servers that survive window close
owner: claude
status: in_review
priority: p1
created: 2026-07-02
updated: 2026-07-02
depends_on: []
related: ["[[INFRA-001-github-actions-ci]]"]
---

# INFRA-002 — Stop script for orphaned Kochi servers

> **Why (Juan's report):** "when I run start-kochi-engine... it gets my pc really slow
> after some time, and even if I close the tab the server keeps running."

## Diagnosis

Two stacked causes, confirmed on the machine (ports were clean post-reboot; the
mechanism is in the launch path, not stuck state):

1. **Orphaned children.** Both `next dev` (Next 15) and `uvicorn --reload` run the real
   server in a **child process**. Closing the console window/tab kills the processes
   attached to that console, but the child survives as a windowless orphan that still
   holds port 3000/8000. Well-known Windows behavior for both tools.
2. **The orphan then never gets replaced.** The start scripts' port guard sees
   "3000 already in use" and refuses to start a fresh server — so every later session
   silently talks to the same ever-aging `next dev`, whose heap grows with every Fast
   Refresh recompile (multi-GB after long enough). That growth is the PC slowdown.

The engine side is mostly innocent: `watchfiles` is installed, so uvicorn's reloader
uses OS notifications (not polling), and the FastAPI process stays flat.

## The fix

- **`scripts/stop-kochi.cmd`** (new): tree-kills (`taskkill /T /F`) whatever listens on
  3000/8000, then sweeps orphaned node/python processes whose command line or
  executable path lives inside this project **or** whose command line runs
  `uvicorn api:app` (agent runtimes start the engine with their own python and no
  project path in the command line — found live: the engine `.venv` shim spawns the
  real listener from the Codex runtime interpreter). Sweep kills are tree-kills too,
  so a supervisor's respawned worker can't survive. Re-checks the ports at the end and
  exits 1 if anything still holds one. Caveat by design: the sweep also kills an
  in-flight `npm test`/`tsc` from this folder and any agent-run engine — run it when
  work is idle.
- **`scripts/start-kochi-full.cmd`**: new `--restart` flag (calls stop-kochi first,
  composable with `--clean`); port-busy messages now explain the orphan problem and
  point at stop-kochi instead of dead-ending.
- **`scripts/start-kochi-dev.cmd`**: same message fix.
- **README.md**: stop-kochi documented next to the start scripts.

## Acceptance criteria (verified live 2026-07-02, Codex CLI untouched throughout)

- [x] With engine (uvicorn --reload) + web (next dev) running, `stop-kochi.cmd` left
      ports 3000 and 8000 free, exit 0, no project node/python processes alive.
- [x] `stop-kochi.cmd` on an idle machine: exit 0, "ports free" message, kills nothing.
- [x] `--restart` wiring: flag parsing verified for all combos (`--clean`, `--restart`,
      both, neither) and `call stop-kochi.cmd` returns control and continues. The
      start path itself is pre-existing, unchanged code.
- [x] No app code touched — scripts + README only (CI unaffected).

## Out of scope

- Making the spawned windows kill their children on close (would need a wrapper that
  traps CTRL_CLOSE_EVENT — not worth it; stop-kochi is the reliable path).
- Next.js dev-mode memory growth itself (upstream behavior; restarting is the cure,
  and production builds don't have it).
