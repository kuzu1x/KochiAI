---
title: Scalability & Systems Audit — 8 issues, prioritized
status: in-progress   # issues 1–2 FIXED 2026-07-01; issues 3–8 are backlog
date: 2026-07-01
owner: Juan
related: [[multi-agent-coordination-sync]], [[conversation-id-durable-memory]]
---

# Scalability & Systems Audit (2026-07-01)

Full-repo review by Claude Code: code structure, agentic workflow, tickets, feedback
systems. Headline: **the code is healthy for this stage — the risk is in the process
layer.** The documented systems (AGENTS.md rules) are ahead of their enforcement:
nothing (git, CI, a single ticket home) makes the rules physically true.

Each issue below: what it is → why it handicaps scale → the fix. Ordered by priority.

---

## 1. The moat is not in version control 🔴 ✅ FIXED 2026-07-01

**What:** `kb/roles/`, `kb/universal/`, `notes/`, and the stray `Kochi Notes/` vault are
all **untracked** in git. That's the knowledge base — the thing KNOWLEDGE_BASE.md calls
"the moat" — plus every feedback/learning/architecture note. `notes/GUIDE.md` promises
"your notes live in git," but they don't. Also: a ~472-line finished-but-uncommitted
diff sitting in the working tree (page.tsx +410, AGENTS.md Qwen re-add, api.py dup-field
fix, scripts), which breaks the "git is the changelog" rule.

**Why it matters:** OneDrive sync is currently the only backup of the product's core
asset. One bad sync = the moat is gone. And with 3 agents sharing one working tree,
uncommitted work is invisible work — the next agent diffs against a baseline that
doesn't match reality.

**Fix:** commit `kb/` + `notes/` (gitignore `.obsidian/` — editor workspace churn);
commit the pending diff in logical chunks. Minutes of work.

---

## 2. Tickets have three competing sources of truth 🔴 ✅ FIXED 2026-07-01
> Resolution: single home = `notes/tickets/` (markdown + frontmatter, in the Obsidian
> vault, in git). `tickets/` and `TASKS.md` tombstoned; AGENTS.md §3/§4/§6 and CLAUDE.md
> updated. Notion demoted to optional hand-maintained roadmap — never agent-read/written.

**What:** AGENTS.md §3 rule is "each thing has exactly ONE home." Tickets have three:
- **Notion** — declared the live PM layer (AGENTS.md §3, Qwen's workflow §4).
- **`tickets/*.md`** — tracked in git, referenced from code comments (`tickets/web-002`).
- **`TASKS.md`** — declared retired, but still opens with "Read this first" and
  CLAUDE.md still lists it FIRST in the required reading.

**Why it matters:** every agent lands cold, every session. An agent following CLAUDE.md
reads a retired state file; Qwen is told Notion; Codex's spec lives in `tickets/`.
Process-doc drift silently misroutes every future session — worse than code drift.

**Fix:** pick ONE home, tombstone the others (one-line "moved to X" stub), fix the
CLAUDE.md reading list and AGENTS.md pointers.

---

## 3. Multi-agent coordination proposal is over-engineered for now 🟠

**What:** [[multi-agent-coordination-sync]] proposes a coordinator daemon, 10–30s
bidirectional Obsidian↔Notion sync with conflict resolution, a Discord command bot, and
WhatsApp alerts — for 3 agents + 1 human, before M1 has cleared its gate.

**Why it matters:** the bidirectional sync is a distributed-systems problem (conflicts,
echo loops, partial writes, mtime unreliability — worse under OneDrive) disguised as
"~150 lines." It will eat more time than it saves. ARCHITECTURE §3 already says: don't
build M2/M3 infrastructure before M1 clears. This is M3 infrastructure for the
meta-project.

**Fix:** keep only the cheap parts — git-tracked ticket files as the single source
(zero API calls, free audit trail) + a fire-and-forget Discord webhook for
started/finished. Shelve coordinator/pause/resume until agents run unattended.

---

## 4. Nothing enforces the definition of done (no CI) 🟠

**What:** AGENTS.md §6 requires passing tests; there is no `.github/`, no CI, no
branch/PR flow. Agents self-report "16 passed" and nothing verifies it.

**Why it matters:** with 3 agents committing to main, one broken commit silently
becomes the next agent's baseline. The confirm-gate reads a prose report, not a diff.

**Fix:** minimal GitHub Actions — pytest (`engine/`), web tests, `tsc --noEmit` on
push. ~30 min. Consider moving Juan's confirm-gate onto PR merges: same gate, but diff
+ tests + completion report live in one reviewable place.

---

## 5. Doc–code contract drift (the no-drift rule, violated twice) 🟠

**a) The rate-limit governor doesn't exist.** ARCHITECTURE §5 mandates a token-bucket
governor reading `X-App-Rate-Limit` headers; `riot_service.py` is a reactive 429-retry
with `time.sleep` + `print`. Fine for a dev key — but it's silent contract drift.
Either build the minimal governor or amend §5 to "reactive backoff for M1, governor at M2."

**b) Digests persist to two stores.** `coaching_service.py` writes digests to
`engine/fixtures/*.json` (the read path); `api.py:_persist` also writes them to the DB
(`repo.save_digest`) — which nothing ever reads. Two caches, one write-only = drift by
design. Pick the DB as the cache (already the §7 contract) and make `fixtures/`
test-fixtures-only. Trap: real player data currently lands in a folder *named*
`fixtures`.

---

## 6. `app/page.tsx` is a 1,358-line monolith 🟠

**What:** the entire chat UI — state machine, modes, selectors, composer, error
handling — is one component. `components/` has exactly one file. Every web ticket says
"edit page.tsx."

**Why it matters:** violates the AGENTS.md §5 no-spaghetti rule by accumulation, and
it's an agent-workflow problem: all web work contends over one giant file — merge
conflicts + context-window waste for every Codex session.

**Fix:** its own ticket before the next web ticket lands: split into composer, message
list, source selector, dev panel + a chat-state hook.

---

## 7. Engine packaging + concurrency (note now, fix at M2) 🟡

- Flat top-level modules (`import quota`, `import config`) — only works with CWD =
  `engine/`. Bites at containerization. Make it a package + `pyproject.toml`.
- Sync endpoints calling blocking `requests`; 429 backoff `time.sleep`s inside the
  request → pins threadpool workers under concurrency. Move to async `httpx` when real
  users arrive.
- `quota.py` check-then-record race (two concurrent requests both pass the limit check).
- Quota keys off `digest.get("puuid")` — the client can supply the digest directly (or
  omit puuid) via `/coach`, bypassing quota. Dev affordance — **must die at M2**; listed
  here so it doesn't survive by inertia.

---

## 8. Backup depends on pushing — the path is a OneDrive ghost 🟡 (revised 2026-07-01)

**What (corrected):** OneDrive is deleted from this PC — the `OneDrive\Desktop` path is
just a leftover name, files are local-only. So the sync-churn risk is gone, but so is
the accidental backup: **this machine is the only copy of anything not pushed.**
Discovered during the fix: work happens on `feat/python-engine-m1` and origin was
6 commits behind; `origin/main` had only the initial commit.

**Fix:** push after every session (an agent habit + eventually a reminder/hook). Merge
the feature branch to `main` when M1 closes so GitHub's default view reflects reality.
Optional cleanup later: rename the path out of `OneDrive\Desktop` to something like
`C:\dev\KochiAI` for hygiene (breaks the Obsidian vault path + venv — do it deliberately).
Done in the same sweep: removed the root-level `feedback_example` duplicate; gitignored
`Kochi Notes/` (personal scratch vault) and `.obsidian/` editor state.

---

## The order of work

1. ✅ Commit KB + notes; commit the pending diff. *(done 2026-07-01)*
2. ✅ Collapse tickets to one home (`notes/tickets/`); fix pointers. *(done 2026-07-01)*
3. Add CI (half a day incl. headless test run).
4. Move the repo out of OneDrive (~1h, re-clone + re-venv).
5. Ticket: split page.tsx. Ticket: unify the digest cache.
6. Shelve the coordinator/sync architecture; keep git tickets + Discord webhook.
7. Wire KB retrieval into `coach.py` — the single biggest free-tier quality lever
   (ARCHITECTURE §8 already says so); ingestion side already landed.

**Theme:** the rules are good. The gaps are wherever nothing makes the rules
physically true.
