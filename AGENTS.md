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

- `ARCHITECTURE.md` = the contract (data model, Match Digest schema, API shapes, tiers).
- `AGENTS.md` (this file) = the rules.
- `TASKS.md` (or the issue tracker) = current state — what's in progress, by whom, what's next.

**The contract rule:** if your change alters anything defined in `ARCHITECTURE.md`
(a data model field, the digest schema, an endpoint shape, a tier boundary), you **must**
update `ARCHITECTURE.md` in the *same* change and call it out explicitly in your summary.
No silent contract drift — other agents rely on that file being true.

**Before starting a task:** read the relevant `ARCHITECTURE.md` section + check `TASKS.md`
so you don't collide with another agent. **After finishing:** update `TASKS.md` and write
a one-paragraph summary of what changed and any contract impact.

---

## 4. Division of labor

Two agents, v0.1. Both used from their GUI surfaces (desktop/IDE app) — no CLI.
Default ownership. Flexible, but stay in lane unless coordinating.

- **Claude Code — engine, architecture, product-soul, and bulk/content work.**
  Owns the Python engine end-to-end: the coaching system prompt, Match Digest extraction,
  the knowledge layer / RAG, the Riot Service (proxy/cache/governor), non-trivial refactors,
  docs, and reviewing Codex's work against `ARCHITECTURE.md`. Also handles well-specified
  bulk/content work (KB doc entries, test fixtures, ES/EN copy) since it's already the
  engine owner — no separate throughput agent at this scale.

- **Codex — web layer build velocity.**
  Next.js app scaffolding, chat UI, API routes, auth/session wiring, tests for the web
  layer. Turns specced tickets into working code fast.

When a task crosses the web/engine seam (e.g. a feature that changes the digest schema),
Claude Code defines the contract first, then Codex implements the web side against it.

> Qwen Code (CLI) was evaluated and dropped for v0.1 — not worth the added coordination
> and a CLI workflow at solo, nightly-build scale. Revisit when volume (KB content at
> scale, automated jobs, many users) makes a cheaper bulk model worth the overhead, and
> when GUI front-ends for it have matured.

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

## 6. Definition of done

A change is done when: it works, it respects every §2 constraint, it has tests where it
matters, `TASKS.md` is updated, and — if it touched a contract — `ARCHITECTURE.md` is
updated in the same change. PRs/changes stay small and single-purpose; one capability per
change beats a giant batch.

## 7. When to stop and ask Juan (don't guess)

Proceed autonomously on anything specced. **Stop and surface a decision** when:
- A constraint in §2 seems to block the cleanest implementation.
- A task implies changing the v1 scope, a tier boundary, or the data model in a way not
  already in `ARCHITECTURE.md`.
- You'd need to pick between two genuinely different architectures with long-term cost.
- Anything touches the Riot key, billing, or the production-key application.

One sharp question beats a confident wrong build.
