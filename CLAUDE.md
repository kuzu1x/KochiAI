# CLAUDE.md — Kochi (prototype codename)

An honest AI **League of Legends coach** for **Iron–Gold** players. Chat-based,
**post-game** analysis. Diagnoses *why this specific player* is losing, not what everyone
at their rank does wrong. Chat window, not a stats dashboard.

## Before any work, read these (the contract):
- **`notes/tickets/`** — the live PM layer: one markdown file per ticket (frontmatter =
  `id`/`owner`/`status`/`priority`). Work from a ticket, not chat scrollback. (`TASKS.md` is retired.)
- **`ARCHITECTURE.md`** — what we're building, the components, the data model. The contract.
- **`AGENTS.md`** — how we work, division of labor, the hard constraints, the no-drift rule.
- **`VOICE.md`** — the coach's persona + the Leak Profile diagnostic engine. The product's soul.
- **`KNOWLEDGE_BASE.md`** — the KB architecture + grounding discipline.

## Hard rules (full list in `AGENTS.md §2`):
- Riot API key is **server-side only**, never committed, env-injected.
- **Post-game analysis only** — no live overlays, no competitive-edge data.
- The coach **reasons over grounded context** (player stats + KB) and **never invents** facts.
- Diagnose the person, not the symptom — "die less" is banned. One leak, one plan.
- **No silent contract drift:** change a data model / digest schema / API shape → update
  `ARCHITECTURE.md` in the same commit.

## Version memory
**Git.** Commit every change with a clear message — that *is* the changelog. No custom
versioning system. No formal CHANGELOG.md until there are real releases (M2+).
