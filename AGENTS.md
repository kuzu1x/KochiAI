# AGENTS.md

> Shared operating rules for every AI agent working in this repo
> (**Claude Code**, **Codex**, **Qwen 3.7 Plus**). Read this and `ARCHITECTURE.md`
> before doing anything. `ARCHITECTURE.md` is *what we're building*. This file is
> *how we work*.

---

## 1. North star (memorize this)

An honest AI League of Legends coach for players who want to climb. Connect a Riot ID →
read real ranked games → diagnose mistakes specifically and rank-appropriately →
prescribe 1–3 fixes → remember and track them across sessions. **Chat window, not a
stats dashboard.** The value is the diagnosis and the plan.

If you're ever unsure whether something belongs in the product, ask: *does it make the
coaching sharper, more honest, or more personal?* If not, it probably doesn't ship in v1.

---

## 2. Hard constraints — never violate these

These come from Riot policy and product integrity. Breaking one can get API access
revoked or kill the product's value. They override convenience, speed, and any ticket.

1. **Riot API key is server-side only.** Never in client code. Never committed. Always
   env-injected. If you see a key heading toward the frontend or a commit, stop and flag it.
2. **All Riot calls go through the rate-limit governor and cache.** Never call Riot
   directly from feature code. Never re-fetch a match we've already processed.
3. **Post-game analysis only.** No live-game features, no overlays, nothing that surfaces
   info giving a competitive edge not available in the normal client.
4. **A free tier always exists.** Don't build a hard paywall over the whole product.
5. **No crypto / blockchain / NFT** anywhere. Not as payment, not as a feature.
6. **Coaching stays honest, specific, rank-calibrated.** No flattery padding, no generic
   10-tip lists. If your change makes the coach vaguer or softer, it's wrong.
7. **Don't expand v1 scope.** The "out of scope" list in `ARCHITECTURE.md §2` is binding.
   Tempted to add live tracking, multi-game, a dashboard, fine-tuning? Don't. Flag it for
   the backlog instead.

---

## 3. Source of truth & handoff protocol

Each thing has exactly ONE home — never duplicate state across them:
- `ARCHITECTURE.md` = the **contract** (data model, Match Digest schema, API shapes, tiers).
- `AGENTS.md` (this file) = the **rules**.
- `STYLE_GUIDE.md` = the **visual identity** for web UI work. Read it before changing
  `app/`, `components/`, or user-facing layout/copy.
- **`notes/tickets/`** = the **live PM layer** — one markdown file per ticket, with YAML
  frontmatter (`id`, `owner`, `status`, `priority`). Managed in the Obsidian vault, versioned
  in git. This is "what's happening now." Copy `notes/tickets/_ticket-template.md` to start one.
- **Git history** = the changelog (every change is a commit).
- `TASKS.md` is retired as a state tracker — `notes/tickets/` replaces it. Notion, if used at
  all, is a hand-maintained roadmap view — **never** a source of truth agents read or write.

**The ticket is the unit of work and the durable spec.** An agent works from a ticket file,
not from chat scrollback. Lifecycle (the `status` frontmatter field): **backlog → ready →
in_progress → in_review → done.** Juan writes/prioritizes the spec (backlog) and is the only
one who sets `status: done` — the confirm-gate.

**The contract rule:** if your change alters anything defined in `ARCHITECTURE.md`
(a data model field, the digest schema, an endpoint shape, a tier boundary), you **must**
update `ARCHITECTURE.md` in the *same* change and call it out explicitly. No silent contract
drift — other agents rely on that file being true.

**Before starting a ticket:** read the relevant `ARCHITECTURE.md` section + the ticket's
dependencies so you don't collide with another agent. **After finishing:** set the ticket's
`status: in_review` and append the completion report (§6) to the ticket file itself.

---

## 4. Division of labor

Three agents. Default ownership below — flexible, but stay in lane unless coordinating.

- **Claude Code — engine, architecture, product-soul, and bulk/content work.**
  Owns the Python engine end-to-end: the coaching system prompt, Match Digest extraction,
  the knowledge layer / RAG, the Riot Service (proxy/cache/governor), non-trivial refactors,
  docs, and reviewing Codex's work against `ARCHITECTURE.md`. Also handles well-specified
  bulk/content work (KB doc entries, test fixtures, ES/EN copy) since it's already the
  engine owner — no separate throughput agent at this scale.

- **Codex — web layer build velocity.**
  Next.js app scaffolding, chat UI, API routes, auth/session wiring, tests for the web
  layer. Turns specced tickets into working code fast.

- **Qwen (CLI) — infra, scripts, and well-scoped utility work.**
  Dev tooling, startup scripts, CI helpers, and any well-defined task that doesn't touch
  the engine contract or the web architecture. Runs from the repo root on the CLI.
  Good fit for: infra fixes, KB content at scale, automated jobs, repetitive-but-precise
  tasks where a cheap fast model pays off.

When a task crosses the web/engine seam (e.g. a feature that changes the digest schema),
Claude Code defines the contract first, then Codex implements the web side against it.
Qwen never touches the engine contract or the digest schema — if a ticket looks like it
might, stop and flag it to Juan before proceeding.

### Qwen — how to find your work

1. **Start in the repo root** (`KochiAI/`) and run `AGENTS.md` first (you're reading it).
2. **Also read `ARCHITECTURE.md`** — know what you must not break.
3. **List `notes/tickets/`** and find tickets whose frontmatter says `owner: qwen` and
   `status: ready`. Pick the highest-priority one (p0 > p1 > p2 > p3).
4. Read the full ticket. It will tell you exactly what to change and how to verify.
5. Set `status: in_progress` (and bump `updated:`) before you start.
6. When done: set `status: in_review` and append your completion report at the bottom of the
   ticket file (see §6 for the required format). Do **not** set `done` — that's Juan's gate.

---

## 5. Code conventions

- **TypeScript**, strict mode. No `any` without a written reason.
- Riot and LLM access live behind **internal interfaces** (`RiotService`, `LLMProvider`) —
  feature code never imports an SDK or a key directly.
- The **Match Digest schema is versioned** (`digest_schema_version`). Don't change its shape
  without bumping the version and updating `ARCHITECTURE.md §7`.
- Secrets only via env. There is never a reason to hardcode a key or commit a `.env`.
- Every non-trivial module ships with at least a basic test. The Riot Service and the digest
  extractor need real tests (use recorded fixtures, not live API calls).
- Clear names over clever ones. Comment the *why*, not the *what*.
- **No spaghetti, ever.** Code must read cleanly for both humans and agents. Keep functions
  small and single-purpose; if a module sprawls past easy readability, refactor it before
  adding more. Clarity is a feature — the next reader is often an AI with no memory of *why*.

## 6. Definition of done

A ticket is **not** done until all of these hold (Juan runs this list at the confirm-gate):
- [ ] It works and respects every §2 hard constraint.
- [ ] Tests where it matters (Riot service, digest, anything touching a contract); they pass.
- [ ] Reads cleanly per §5 — no spaghetti; comments explain the *why*.
- [ ] If it touched a contract, `ARCHITECTURE.md` was updated in the **same** change.
- [ ] Small and single-purpose — one capability, not a giant batch.
- [ ] A **completion report** is appended to the ticket file (below).

### The completion report — append it to the ticket file when you move it to in_review

This is the graphic layer Juan actually reads, and the breadcrumb for debugging if something
breaks later. Write it in **plain language a non-technical founder can follow** — not a code
dump — and always include:
- **What I did** — the change in a sentence or two.
- **How** — the approach and *why* this way.
- **What I touched** — every file changed, plus any contract / schema / API impact.
- **Tests** — what was run and the result (e.g. "16 passed").
- **Risks / watch-outs** — what could break, what to check, anything deferred or assumed.
- **Verify** — the exact step Juan can take to confirm it works.

If a later change breaks something, this report is how we trace what moved and when.

## 7. When to stop and ask Juan (don't guess)

Proceed autonomously on anything specced. **Stop and surface a decision** when:
- A constraint in §2 seems to block the cleanest implementation.
- A task implies changing the v1 scope, a tier boundary, or the data model in a way not
  already in `ARCHITECTURE.md`.
- You'd need to pick between two genuinely different architectures with long-term cost.
- Anything touches the Riot key, billing, or the production-key application.

One sharp question beats a confident wrong build.
