# engine/KNOWLEDGE_BASE.md
### The Knowledge Base — what the coach knows, and how it knows it

> The KB is the moat. The model *reasons*; the KB *remembers*. Diagnosis quality is capped
> by KB quality, so this is curated, not scraped. **v0.1 scope: Iron–Gold fundamentals only**
> (a bounded, mostly patch-stable corpus — see VOICE.md scope note).

> **Authoring (operational):** this doc is the *strategy*. To actually write and upload cards,
> follow **[`kb/README.md`](kb/README.md)** — folder layout, the card format + template, the
> NotebookLM → QC → commit workflow, and the starter card list.

---

## 1. Two things people conflate (don't)

- **The refinery** = where KB content is *authored* (NotebookLM, manual writing). Upstream.
- **The knowledge base** = a **vector store** the engine queries at runtime via RAG. Downstream.

NotebookLM is not the KB. It's a tool for *making* KB content. The engine can't query it live.
The pipeline always ends in our own vector store.

```
YouTube coaching / VOD commentary / pro notes
        │   (NotebookLM digests transcripts → structured docs, summaries, mindmaps)
        ▼
   Juan: quality-control + edit  ← manual gate is a FEATURE at this scope
        ▼
   chunk  →  embed  →  VECTOR STORE   ← this is the actual KB
        ▼
   engine retrieves via RAG at coaching time
```

**Important limit:** NotebookLM reads *commentary / transcripts*, not gameplay pixels. It's
perfect for coaching content where the value is the explanation (a high-elo player thinking
out loud). It cannot analyze a silent replay. Raw-replay/video understanding is a separate,
much-later R&D problem — **not** in scope. The realistic "depth" upgrade is the Riot timeline
Deep Engine, not video.

---

## 2. Content layers (what goes in)

| Layer | Stability | Source | In v0.1? |
|---|---|---|---|
| **Universal fundamentals** — the 4 dimensions (Mental, Mechanical, Economy, Macro/Awareness), incl. the tempo/wave/gold model | patch-stable | pro coaching content + curated writing | ✅ core |
| **Role / lane fundamentals** — per lane: the job, win conditions, common leaks, drills | semi-stable | sourced (covers lanes Juan doesn't main) | ✅ light |
| **Champion notes** — spikes, combos, matchups | patch-volatile | sourced | ⚠️ minimal (low elo needs fundamentals, not matchup tables) |
| **Patch / meta** — current-patch deltas | fast-changing | Gemini google-grounding, narrow use (§4) | ⚠️ later |

The fix for a leak is **lane-specific** and lives here. Diagnosis is universal (the 4
dimensions); prescription is retrieved from the role/lane layer. A "broad fix" = "die less"
again, so the KB is what makes fixes specific.

---

## 3. Retrieval tagging

Every chunk tagged: `role × rank_band × dimension × patch`. The coach retrieves narrowly —
e.g. *"Silver, ADC, Economy leak, patch 26.X"* — so advice is for *this* player, not generic.
Mid-lane content is Juan's primary-source contribution (highest quality); other lanes are
sourced. Populating this is the Qwen content-work lane from AGENTS.md.

---

## 4. How the model uses knowledge (grounding discipline — kills hallucination)

The coach **reasons over grounded context; it does not recall League facts from memory.**
Three grounding sources, in priority order:

1. **Player match data** — injected, structured, from the Riot API. The model can't
   hallucinate stats it's handed. This is ground truth about *what happened*.
2. **The KB (RAG)** — retrieved fundamentals/fixes for the diagnosed leak. Ground truth about
   *what good looks like*. **Status: wired 2026-07-02 (ENG-001).** `coach.py` retrieves on
   champion/role/win-loss/lane-diff/pattern signals and injects a PLAYBOOK block into the
   grounded system prompt when there are hits; zero hits = no block, prompt unchanged.
3. **Google-grounding (Gemini `google_search` tool) — narrow use only.** Reserved for
   patch/meta freshness ("what changed in 26.X"). It is a deliberate, **billed** tool
   (~$35/1k grounded queries), not ambient web access — and it must **not** fire in the
   general diagnosis loop. Live web in the middle of a diagnosis pulls random sources into
   personal advice. Default it OFF; enable per-query only for patch lookups.

System-prompt rule: *if the data and KB don't support a claim, say so — never invent.*

---

## 5. Model layer (v0.1)

- **Default model: Gemini Flash**, behind the provider-agnostic `LLMProvider` interface
  (ARCHITECTURE §9) — cheap, fast, strong enough when *grounded* per §4. Swappable.
- **Tier routing later:** stronger model for paid-tier depth without touching feature code.
- The win isn't the model's raw League IQ — it's grounding discipline + the KB + the persona.

---

## 6. Tiering = resolution of knowledge (the paywall)

Same pattern as the Leak Profile: depth is the product, not access.

- **Free:** universal fundamentals + coarse fixes. Genuinely useful, beats a chatbot.
- **Mid:** sub-dimension knowledge, the tempo/wave/gold modules, lane-specific drilling.
- **Pro:** champion-pool / matchup strategy + the Deep Engine (timeline). Earned depth.

Build the full KB; gate how much gets *retrieved and shown* by tier. Clean against Riot's
"transformative depth" monetization rule.
