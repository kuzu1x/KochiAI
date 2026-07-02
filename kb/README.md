# kb/ — Knowledge Base source of truth

This folder is where KB content is **authored**, in plain Markdown, under git. It is the
*source of truth*. The engine never reads these files at coaching time — instead an **ingestion
step** (being built: `python -m kb.ingest`) reads `kb/**/*.md`, chunks + embeds each card, and
writes the **vector store** the coach actually queries via RAG.

```
   you author here (kb/*.md, git)  ──ingest──▶  vector store (derived)  ──RAG──▶  the coach
        ^ the moat                                  ^ rebuildable from source
```

**You only ever edit Markdown here. You never touch the vector store by hand.** If the store
gets corrupted or the embedding model changes, we just re-ingest from these files. That's the
whole point of keeping the source in git. See `../KNOWLEDGE_BASE.md` for the strategy behind this.

---

## Division of labor (so your week isn't blocked on my build)

- **You, this week:** write cards in the format below and commit them. That's it. You do **not**
  need the ingestion pipeline to exist to start writing — the cards are useful, reviewable, and
  versioned the moment they're in git.
- **Me (engine):** build `kb.ingest` (cards → vector store) and wire KB retrieval into the coach.
  Tracked as tickets; lands independently of your authoring.

When both are done, your committed cards start grounding real coaching automatically.

---

## The golden rules of a card

1. **One concept per file** (atomic). "Overstaying after a kill" is a card. "Mid lane" is not —
   it's a folder of cards.
2. **Small.** ~150–400 words. If it needs headers-within-headers, split it.
3. **Self-contained.** A card is retrieved *alone*, out of context. It must make sense with no
   neighbors.
4. **Rank-honest.** Written for Iron–Gold. "What good looks like" = reachable next game, not
   Challenger theory.
5. **Plain text.** ASCII is fine; no images. The body is what gets embedded — write it for a
   reader, not a slide.

---

## Folder layout

```
kb/
  universal/      # the 4 dimensions + tempo/wave/gold — patch-stable, write these FIRST
  roles/
    mid/          # your primary-source strength (highest quality)
    top/
    jungle/
    adc/
    support/
  champions/      # minimal for now (low elo needs fundamentals, not matchup tables)
  patch/          # later — current-patch deltas only
```

Filename = the card id: `kb/universal/mental-overstaying-after-kills.md`. Kebab-case, descriptive.

---

## Card format

Every card is frontmatter (the retrieval tags) + a short body. Copy `_template.md` to start.

```markdown
---
id: mental-overstaying-after-kills
title: Overstaying after a kill (the kill-high trap)
layer: universal            # universal | role | champion | patch
dimension: mental           # mental | mechanical | economy | macro
role: any                   # any | top | jungle | mid | adc | support
rank_band: iron-gold        # iron-gold | iron | bronze | silver | gold | any
volatility: evergreen       # evergreen | patch-bound
patch: null                 # set ONLY if volatility is patch-bound, e.g. "26.12"
source: "Coach Curtis VOD 2026-05 (NotebookLM digest)"
---

**What it is.** You get a kill, the dopamine hits, and instead of resetting you chase the next
play — deeper, with no vision, while the enemy is respawning angry. The death comes seconds after
the kill.

**Why it keeps you stuck (Iron–Gold).** At this rank the enemy doesn't punish a *single* greedy
step — they punish the *fifth* one, late. So the habit feels free for most of the game and then
deletes a 4-kill lead in one fight. It reads as "bad luck," which is why players never fix it.

**What good looks like.** After every kill: one beat to ask "where is everyone else?" If you can
name the threats, keep going. If you can't, you back or reset. The kill is the *end* of the play,
not the start of the next one.

**The pass/fail fix.** For the next game: after each kill, glance at the minimap before you take
one more step. Pass = you can point to the nearest threat. Fail = you moved without looking.

**Retrieve on:** post-kill deaths, deaths in enemy territory, kill streak lost, "why did I die".
```

The last `Retrieve on:` line is optional but helpful — it's a hint for which digest signals should
pull this card. Don't agonize over it; I tune retrieval on my side.

**After editing/adding cards, re-ingest so the coach sees them:** `python -m kb.ingest` from
`engine/` (needs `GEMINI_API_KEY` set in prod so the index and query embedders match; offline
dev without a key falls back to the deterministic hashing embedder).

---

## How to author one (the workflow)

1. **Pick a source** — a coaching VOD / pro commentary on a fundamental (start with your own mid
   knowledge; it's the highest-quality input we have).
2. **Digest it** in NotebookLM (transcript → structured summary). NotebookLM is the *refinery*,
   not the KB — it helps you write, it never gets queried.
3. **Write the card** in the format above. Your judgment is the quality gate — that manual edit
   is a feature at this scale, not a bottleneck.
4. **Save** to the right folder with a descriptive filename.
5. **Commit.** Done. It's now versioned and ready for ingestion.

---

## What to write first (this week's starter set)

Write the spine before the details. Highest leverage, in order:

1. `universal/` — one card per **dimension**: `mental-*`, `mechanical-*`, `economy-*`,
   `macro-*`. 3–5 cards each is plenty to start. These ground *every* diagnosis.
2. `universal/` — the **tempo / wave / gold** model (1–3 cards). The economy backbone.
3. `roles/mid/` — your strength: the mid-lane **job**, win conditions, the 3–4 most common
   Iron–Gold mid leaks, and a drill for each.

Other lanes come later (sourced, or the future content lane). Don't try to be complete — try to
be *right* on the fundamentals. ~15–25 solid cards is a real v0.1 KB.
