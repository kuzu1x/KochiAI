# ARCHITECTURE.md

> **Status:** v1 (prototype). This file is the single source of truth for *what the
> system is and how the pieces fit*. If a change alters a contract defined here
> (data model, the Match Digest schema, an API shape, a tier boundary), the change
> **must** update this file in the same commit. No silent contract drift.

> **Working codename:** `RIFT_COACH` — rename before first real commit.

---

## 1. North star

An honest AI League of Legends coach for players who genuinely want to climb.
You connect your Riot ID, it reads your actual ranked games, and it tells you — in
plain, specific, rank-appropriate terms — what you're doing wrong, what to fix
first, and how to fix it. It remembers your weaknesses across sessions and tracks
whether you're actually improving.

It is **not** a stats dashboard. The interface is a chat window. The value is the
diagnosis and the plan, not a wall of graphs.

**The product test (the M1 gate):** if a session with the coach isn't clearly more
useful than pasting a match into a general chatbot, the product has failed and we
stop and fix the engine before building anything else.

---

## 2. What v1 is (and isn't)

### In scope
- **Rank scope: Iron–Gold only** (largest slice of the ladder; keeps the KB bounded and
  curatable, and matches where the builder + first users actually play).
- Connect by **Riot ID** (`gameName#tagLine`) — manual entry, no login to Riot.
- Pull the player's recent **ranked** matches + per-match **timeline**.
- Extract a structured **Match Digest** (the objective truth of what happened).
- A **coaching engine** that answers a limited number of questions per game,
  honestly and specifically, and proposes 1–3 concrete things to work on.
- A clean **chat UI**.
- **Quota enforcement** (free tier = limited matches/questions). Non-negotiable from
  day one — it's both a product boundary and a Riot rate-limit safety valve.
- Per-player **memory**: recurring mistakes, goals set, progress.

### Explicitly out of v1 (focus discipline + policy safety)
- ❌ Live / in-game overlays — both a build distraction and a Riot policy minefield
  (the "no competitive-edge info not in the client" rule applies to live data).
- ❌ Live billing — can't legally charge on a dev/personal key (see §8). Billing is
  *designed for* but gated behind production approval.
- ❌ Riot Sign-On (RSO) OAuth — requires a production key. v1 uses manual Riot ID.
- ❌ Fine-tuned / custom-trained model — base model + RAG + prompt is the v1 engine.
- ❌ Multi-game (Valorant / TFT) — LoL only.
- ❌ Native mobile app — responsive web only.
- ❌ Social / leaderboards / teams.
- ❌ Heavy historical-trend dashboards — that's the "LoL stats page" we're *not* building.

---

## 3. Milestones (this sequencing protects focus and matches Riot's approval path)

| Milestone | Key type | Goal | Done when |
|---|---|---|---|
| **M1 — Prototype** | Dev/Personal | Prove the data → digest → coaching loop is *good*. Own account + a few friends. | A real player says the advice was sharper and more specific than they'd get elsewhere. **This is the validation gate.** |
| **M2 — Production app** | Apply for Production | Add RSO login + a real free tier; submit working prototype to Riot. | Riot grants Approved/Acknowledged status. |
| **M3 — Monetized launch** | Production | Turn on paid tiers (Stripe, via the US-LLC rail). | Free + paid tiers live, quotas enforced per tier. |

Do not build M2/M3 infrastructure before M1 clears its gate.

---

## 4. System components

```
┌────────────┐   ┌──────────────────────────┐   ┌───────────────────────────────┐
│  Browser   │──▶│ Next.js web + app layer  │──▶│    Python engine (FastAPI)    │
│ (chat UI)  │◀──│  auth · sessions · quota │◀──│                               │
└────────────┘   │  thin chat/coaching API  │   │  Riot Service (KEY LIVES HERE)│
                 └──────────────────────────┘   │  Match Digest extractor       │
                                                │  Knowledge / RAG layer        │
                                                │  LLM orchestration            │
                                                └───────────────┬───────────────┘
                                                                │
                                                   ┌────────────▼────────────┐
                                                   │   Riot API   ·   LLM     │
                                                   └─────────────────────────┘

        Postgres (shared: users, riot links, cached digests, conversations, goals, quota)
        Redis (cache + rate-limit state)
```

Four layers, hard boundaries:
1. **Browser / UI** — dumb, stateless; renders the chat and the connect flow.
2. **Web + app layer (Next.js / TS)** — auth, accounts, sessions, quota enforcement, and
   a thin API the browser talks to. Proxies coaching requests to the engine. **Never holds
   the Riot key.**
3. **Engine (Python / FastAPI)** — the *only* layer that holds the Riot key or runs
   coaching logic: Riot Service, digest extraction, knowledge/RAG, LLM orchestration.
4. **External** — Riot API + LLM provider, behind internal interfaces so they can be
   swapped / rate-limited / cached without touching feature code.

---

## 5. The Riot Service (data layer)

The only part of the system allowed to hold the API key or call Riot directly.

**Endpoints used in v1:**
- `ACCOUNT-V1` — `by-riot-id/{gameName}/{tagLine}` → `PUUID` (the stable player key).
- `MATCH-V5` — `by-puuid/{puuid}/ids` → recent match IDs (filter to ranked queues).
- `MATCH-V5` — `matches/{matchId}` → post-game summary (per-participant final stats).
- `MATCH-V5` — `matches/{matchId}/timeline` → frame-by-frame events. **This is where
  death/kill timestamps live.**

**What the timeline gives us** (the raw material for coaching):
- `CHAMPION_KILL` events: `timestamp`, `position {x,y}`, `killerId`, `victimId`,
  `assistingParticipantIds`. → every death and kill, when and where.
- `ELITE_MONSTER_KILL` (dragon/baron/herald), `BUILDING_KILL` (towers), `WARD_PLACED`,
  `WARD_KILL`, `ITEM_PURCHASED`, `LEVEL_UP`, `SKILL_LEVEL_UP`.
- `participantFrames` every ~60s: `totalGold`, `xp`, `minionsKilled`,
  `jungleMinionsKilled`, `position`, `currentGold`. → CS/min, gold & XP diffs vs lane
  opponent at any minute mark.

**Hard rules (policy + survival):**
- Key is **server-side only**. Never in client code, never in a committed file, env-injected.
- **Cache aggressively.** Matches are immutable once finished — cache a digest forever
  keyed by `matchId`. Never re-fetch a match we've already processed.
- **Rate-limit governor**: a token-bucket / throttling queue that respects both app and
  method limits per region, reads the `X-App-Rate-Limit` / `X-Method-Rate-Limit`
  headers, and backs off on `429` using `Retry-After`. All Riot calls go through it.
- **Region routing**: platform routing for summoner-style endpoints, regional routing
  (americas/europe/asia) for MATCH-V5. Store the player's region/cluster.

---

## 6. The Coaching Engine (the "model")

Not a custom-trained model. A four-layer system where the model is one layer:

**Layer 1 — Data (ground truth).**
The Match Digest: a compact, structured summary of what objectively happened, derived
from the timeline. This is what gets injected into the model so advice is grounded in
*this player's actual game*, not vibes.

**Layer 2 — Knowledge (domain expertise).**
A curated LoL coaching knowledge base, retrieved (RAG) by relevance:
- Role/lane fundamentals, wave management, trading, recall timing, vision principles.
- **Rank-specific heuristics** — what matters at Iron is not what matters at Master.
  The same death means different things at different elos. Advice must be calibrated to
  the player's rank, not generic.
- **The ranked-vs-competitive axis** (first-class):
  - *SoloQ:* climb as an individual — consistency, not int'ing, playing your own win
    condition, tempo, not depending on coordination you won't get.
  - *Competitive/scrim:* 5-man coordinated macro off a draft — setups, vision control
    as a unit, structured objective play.
  - The coach knows (or asks) which mode applies and adjusts.
- Patch-aware context where it matters.

**Layer 3 — Reasoning (the LLM).**
A strong base model behind a **provider-agnostic interface** (so we can swap models or
route by tier). Driven by a coaching system prompt that enforces the product's soul:
- Diagnose → prioritize → prescribe. Never a flat list of 10 things.
- Honest and specific. No flattery, no "good job overall!" padding. If a player is
  griefing their own games, say so.
- Rank-appropriate. Don't give Challenger macro to a Silver player who's dying 8 times
  to the same gank pattern.
- Cite the evidence from the digest ("you died at 14:32 pushed past river with no
  vision and your jungler bot-side — that's the third time this game").

**Layer 4 — Memory (the moat).**
Per-player persistent state: recurring mistakes, goals the coach has set, and whether
they're improving across sessions. A coach that remembers "you keep over-extending on a
losing wave" and checks if it got better next game is the thing no general chatbot does.

---

## 6.1 Match Digest schema (v1.0) — the contract

`MatchDigest.digest_json` is the structured object the coach receives. Shape as of
`digest_schema_version: "1.2"`. When the shape changes, bump the version and update this
section. **Old cached digests stay readable — the version field tells the engine which
shape to expect.** Version history:
- **1.0 → 1.1:** lane-aware `zone` vocabulary + a per-death `in_enemy_territory` flag.
- **1.1 → 1.2:** added `team_context` (all 10 players + lane outcomes + jungler impact). Always
  extracted (zero extra Riot calls — it's in the match + timeline we already pull); the lightweight
  team summary shows at tier 1, the lane/jungler/enemy depth at **tier 2** (`coach._format_digest`
  gates it) — a review-richness lever, not the commercial paywall (see §8). The curated demo digest
  carries a synthetic `team_context` so the demo can exercise tier-2 depth.

1.0/1.1 digests on disk, and the curated demo digest, remain valid older shapes (the coach skips
`team_context` when it's absent).

Extracted by `engine/digest_extractor.py → extract_digest()`.

```json
{
  "digest_schema_version": "1.2",
  "match_id": "LA1_…",
  "puuid": "…",
  "extracted_at": "<ISO-8601 UTC>",

  "player": {
    "champion": "Yone",
    "role": "MIDDLE",          // MIDDLE | TOP | JUNGLE | BOTTOM | UTILITY
    "team_side": 200,          // 100 = blue, 200 = red
    "win": false
  },

  "game": {
    "duration_s": 2215,
    "queue_id": 420,           // 420 = ranked solo/duo, 440 = flex
    "patch": "16.12.788.4269"
  },

  "box_score": {
    "kills": 15, "deaths": 11, "assists": 3, "kda": 1.64,
    "cs_total": 298, "cs_per_min": 8.1,
    "gold_earned": 18473, "gold_per_min": 500.0,
    "damage_to_champions": 0,
    "vision_score": 0, "wards_placed": 0,
    "control_wards_bought": 0, "wards_killed": 0,
    "time_dead_s": 392, "time_dead_pct": 17.7,
    "solo_kills": 0, "first_blood_kill": false
  },

  // CS/gold/level at minute marks (keys are strings "5","10","15","20","25")
  "benchmarks": {
    "5":  { "cs": 35, "cs_rate": 7.0, "total_gold": 1947,  "level": 6  },
    "10": { "cs": 70, "cs_rate": 7.0, "total_gold": 4464,  "level": 8  },
    "15": { "cs": 99, "cs_rate": 6.6, "total_gold": 6830,  "level": 11 },
    "20": { "cs": 143,"cs_rate": 7.2, "total_gold": 10255, "level": 13 },
    "25": { "cs": 199,"cs_rate": 8.0, "total_gold": 12317, "level": 15 }
  },

  // Gold/CS/level diff vs lane opponent. null if role unresolved.
  "lane_diff": {
    "opponent_champion": "Lux",
    "diffs": {
      "10": { "cs_diff": 13, "gold_diff": 1251, "level_diff": 0 },
      "15": { "cs_diff": 22, "gold_diff": 2308, "level_diff": 1 },
      "20": { "cs_diff": 38, "gold_diff": 4137, "level_diff": 1 }
    }
  },

  // One entry per death — the primary coaching signal.
  "death_log": [
    {
      "timestamp_s": 304,
      "minute": "5:04",
      "killer_champion": "Warwick",
      "killer_participant_id": 2,
      "assist_champions": [],
      "position": { "x": 8231, "y": 7839 },
      "zone": "mid_lane",         // own_base|enemy_base|top_lane|mid_lane|bot_lane|river|own_jungle|enemy_jungle
      "in_enemy_territory": true, // closer to the enemy nexus than your own
      "seconds_after_own_kill": 7,// null if NOT a post-kill death
      "kill_streak_going_in": 1,  // kills since last death (before this one)
      "deaths_to_killer_by_now": 1// cumulative deaths to this champion up to this point
    }
    // … one entry per death
  ],

  // One entry per kill.
  "kill_log": [
    {
      "timestamp_s": 297,
      "minute": "4:57",
      "victim_champion": "Lux",
      "assist_count": 0,
      "position": { "x": 6054, "y": 6294 },
      "zone": "river"
    }
  ],

  "objectives": {
    "first_blood_kill": false,
    "dragons_participated": 0,
    "barons_participated": 0,
    "towers_participated": 0,
    "inhibitors_participated": 0,
    "team_dragons": 0,
    "team_barons": 0
  },

  // Pre-computed pattern flags — the coach reads these directly.
  "patterns": {
    "post_kill_deaths": {
      "count": 4,
      "events": [
        { "minute": "5:04", "seconds_after_kill": 7,
          "killer": "Warwick", "streak_lost": 1 }
        // …
      ]
    },
    "deaths_by_zone": {
      "mid_lane": 4, "river": 3, "enemy_jungle": 4
    },
    "repeat_killer": {
      "champion": "Warwick", "count": 6, "adapted": false
    },
    "max_kill_streak_before_death": 4,
    "deaths_in_enemy_territory_pct": 55
  },

  // Teammate / relationship context (schema 1.2). Surfaced to the coach only at TIER 2.
  "team_context": {
    "allies":  [ { "champion": "Yone", "role": "MIDDLE", "kills": 15, "deaths": 11,
                   "assists": 3, "kda": 1.64, "gold": 18473,
                   "damage_to_champions": 38559, "is_player": true } /* …5 */ ],
    "enemies": [ /* …5, same shape, is_player always false */ ],
    "summary": {
      "player_kill_share_pct": 47, "player_damage_share_pct": 33, "player_gold_share_pct": 27,
      "team_carry": "Shyvana", "team_weak_link": "Teemo",
      "player_standing": "carry"          // hard_carry | carry | middle | weak_link
    },
    // gold/cs/level diff per lane at ~15 min — who won and lost their matchup
    "lane_outcomes": {
      "MIDDLE": { "ally": "Yone", "enemy": "Lux", "at_minute": 15,
                  "gold_diff": 2308, "cs_diff": 22, "level_diff": 1, "winning": true }
      // … TOP | JUNGLE | BOTTOM | UTILITY (a role is omitted if unresolved)
    },
    // the player's own jungler — presence early + shared takedowns. null if player IS the jungler.
    "jungler": {
      "champion": "Shyvana", "kills": 8, "deaths": 4, "assists": 6,
      "early_proximity_frames": 3, "early_frames_sampled": 10,
      "shared_takedowns_with_player": 6
    }
  }
}
```

**Zone classification (`engine/digest_extractor.py → _classify_zone`, schema 1.1 — lane-aware):**
Summoner's Rift is read off two diagonals: mid lane runs the main diagonal (`y≈x`, blue↔red
nexus); the river runs the anti-diagonal through the center (baron pit ↔ dragon pit).
- `own_base` / `enemy_base` — within ~2 800 map-units of the respective nexus.
- `river` — hugging the anti-diagonal **and** in the central reach (the baron/dragon corridor).
- `mid_lane` — hugging the main diagonal, outside the river crossing.
- `bot_lane` / `top_lane` — along the map edges (bot = bottom/right; top = left/top).
- `own_jungle` / `enemy_jungle` — everything else, split by which nexus is closer.

> **Why this changed (1.0 → 1.1):** the old classifier was purely *radial* (distance from the
> two nexuses + map center), so it had no concept of lanes and labeled every central point
> `river`. A mid-lane death near the center read as "river," which misleads the player. The
> 1.1 classifier distinguishes the three lanes from the river. Lane-vs-jungle near the mid
> corridor can still be approximate, but the lane/river confusion — the real bug — is fixed.
> `in_enemy_territory` (per death) is computed from nexus proximity, independent of the zone
> label, so the `deaths_in_enemy_territory_pct` stat is unaffected by the zone vocabulary.

**`adapted` flag (repeat_killer):** `true` if deaths by that champion fell in the second
half of the game vs the first (player recognized and adjusted). `false` = no adaptation.

---

## 6.2 Compound AI — the "logical brain" vs the "talking brain"

Shared vocabulary (so every agent describes the system the same way). The product is a
**Compound AI** system: the math and the memory live in a cheap, deterministic layer; the
LLM is the **bidirectional natural-language interface** on top of it. The LLM never
calculates stats or recalls League facts from memory — it *injects* (turns our structured
analytics into coaching the player feels) and, later, *ejects* (turns the player's chat
back into structured profile data we store).

| | **Logical brain** (deterministic / ML) | **Talking brain** (LLM) |
|---|---|---|
| Job | compute the truth, hold the memory | translate truth ↔ natural language |
| Today | `digest_extractor.py` (hand-written heuristics), the cache | `coach.py` + `LLMProvider` |
| Later | trained models (win-prob, leak classification), the persisted Leak Profile | same |
| Cost | cheap, compounds with data | expensive, flat |

This is why grounding discipline (`KNOWLEDGE_BASE.md §4`) is non-negotiable: the LLM is a
spokesperson for numbers it is *handed*, not a source of them.

**Phases of intelligence** (the engine's long arc — we are at the start of Phase 2→3):

1. **Book-smart** — KB / RAG: curated fundamentals retrieved per `role × rank × dimension`.
2. **Observant** — Riot data + deterministic heuristics find the leaks (the digest — *done*).
3. **Personalized** — persist a per-player **Leak Profile + "Coach's Notebook"**; inject it
   into every session; check whether last session's goal improved. ← *next*
4. **Predictive** — once thousands of matches are stored, train ML (win-probability, leak
   classification). **Not now** — but we store data in an ML-ready schema from today so it's
   possible later without a migration.

---

## 6.3 The request flow — where the two brains meet

One coaching turn is a four-step pipeline. Steps 1–3 are the **logical brain** (cheap,
deterministic, our compute); step 4 is the **talking brain** (the LLM — the only place tokens
are spent). Sketched independently by Juan; written down so every agent builds the same flow.

1. **Extract (the "eject" path)** — turn the player's natural-language prompt into structured
   signals: keywords, intent, entities. Cheap (rules + keyword match + embeddings), *not* an LLM
   call. This is the NL→structured half that complements the digest's data→structured half.
2. **Retrieve — hybrid.** Look the signals up against the KB + player profile using BOTH a
   **keyword index** (sparse: exact tokens like "tempo", "tilt", "JG") AND **embeddings** (dense:
   catches paraphrases — "I lose my head after a kill" → tilt). Hybrid beats either alone. Returns
   a small, relevant bundle — *not* the whole history.
3. **Connect + score.** The logical brain ranks the Leak Profile and surfaces *candidate*
   connections (co-occurring leaks, correlated keywords) — a weighted **concept graph**, not
   hand-coded if-then combos that rot on contact with reality.
4. **Reason + verbalize (the "inject" path).** The LLM reasons over the small bundle and writes
   the coaching reply. This is the *only* reasoner.

**The load-bearing rule: the logical brain _proposes_, the LLM _concludes_.** If the
deterministic layer starts drawing conclusions from hand-wired feature combos, it becomes a
brittle expert system that snaps on the first case reality didn't anticipate. All reasoning in
one place (the LLM); all math + memory + retrieval in the other (cheap, deterministic). The token
saving comes from #1–3 handing the LLM a small pre-computed bundle so it never pays tokens to
compute or recall — this *is* grounding discipline (`KNOWLEDGE_BASE.md §4`), drawn as a flow.

**Build order:** `digest_extractor.py` + the profile store already exist (logical brain, in
embryo). The *eject* stage (step 1) and the **keyword index** (step 2's sparse half) are the next
concrete additions — additive, beside the digest extractor, no restructuring. The Shadow LLM stays
deferred (Phase 3–4); deterministic extraction covers v1 and is what actually saves the tokens.

---

## 7. Data model (v1, minimal)

```
Player          puuid (pk), game_name, tag_line, platform, created_at   ← v1 identity key
PlayerProfile   puuid (pk/fk), leak_profile (json: 4 dim severities),
                notebook (json: behavioral notes / "Coach's Notebook"),
                absorption_level, updated_at                            ← Layer-4 memory
MatchDigest     match_id (pk), puuid, queue, champion, role, win,
                digest_json (the structured §6.1 summary), digest_schema_version,
                created_at                                              ← cached forever
Conversation    id (pk), puuid, match_id (nullable), created_at
Message         id (pk), conversation_id, role, content, created_at
Goal            id (pk), puuid, label, metric, source_match_id, status,
                created_at, resolved_at
QuotaCounter    puuid, period, matches_analyzed, questions_asked        ← per-day caps (LIVE)
User / RiotLink (email auth + verified Riot link)                       ← layer on at M2
```

`MatchDigest.digest_json` is a **versioned schema** (`digest_schema_version`). When the
digest shape changes, bump the version and update this file — old cached digests stay
readable.

**v1 keys on `puuid`, not `user_id`.** There is no app-auth in the beta (10–20 known
players), so the PUUID *is* the identity. `User`/`RiotLink` (email login + a verified
Riot link) layer on at M2 without reshaping the other tables — they just add a `user_id`
that owns a `Player`.

**Storage (v1):** one **SQLAlchemy** layer behind a `DATABASE_URL`. Local/beta runs on
**SQLite** (zero-infra, file-based); production swaps to **Postgres** (Supabase/Neon, with
`pgvector` for the KB and behavioral vectors) by changing the URL only — same schema, no
code change. JSON columns keep digests/profile **ML-ready** (Phase 4) without committing
to a column shape early. This replaces the earlier "3 separate databases" sketch — one
Postgres with JSON + `pgvector` does all three jobs until volume forces a split.

---

## 8. Tiers — the paywall (designed for, gated until M3)

A **free tier is mandatory** under Riot policy. **The paywall axis pivoted (2026-06-29):**
we no longer charge for *depth of a single game's review*. We **give the deep review away** —
the per-game depth is the "wow" that proves Kochi beats a generic chatbot — and we charge for
the **longitudinal commitment layer** (goals, dashboards, climb tracking). Depth sells the
product; the habit-tracking layer is what people pay to keep.

| | **Free** (required) | **Paid** (M3) |
|---|---|---|
| Per-game review | **the full deep review** — every digest signal: death/kill zones, post-kill timing, repeat-killer, lane diff, pre-computed patterns, *and* teammate/relationship context | same, plus richer multi-leak passes |
| Voice / model | **Haiku** — full coaching persona, asks before it prescribes, ends each chat with one piece of advice | **Sonnet** when the moment earns it (priority routing) |
| Memory | light — remembers what you're working on across chats | long-term dev plan + cross-game habit tracking |
| Goals & dashboards | — (nudged to upgrade) | **the paid surface**: goal tracker, climb / W-R dashboards, trend views |
| Matches analyzed | 1–3 / period | full recent history |
| Questions / match | small N | high / soft |

The free review is deliberately generous: the per-game depth *is* the demo. Quota enforcement
(§7) lives in the backend from v1 even though everyone's on free, so swapping in paid limits at
M3 is a config change, not a refactor. The engine `tier` param (1/2) stays a **review-richness**
lever (the `coach._format_digest` gate) — but it is **no longer the commercial boundary**;
goals/dashboards + model routing are.

**Free-tier quality depends on the KB, not the tier.** The per-game digest tells the coach *what
happened*; the KB (`KNOWLEDGE_BASE.md`) is what lets it say *why it matters at this rank and what
good looks like*. Wiring KB retrieval into the coach is the single biggest free-tier quality
investment — it is not yet built (the coach reasons over the digest only today).

**Billing (M3):** Stripe subscriptions. Reuse the **US-LLC → Stripe** path already
mapped for the pet-gadget store. No crypto, ever (Riot policy).

---

## 9. Tech stack (confirmed — hybrid)

The web/app layer and the engine have different needs, so they're split. This keeps the
chat UI fast and easy to build while giving the coaching/data layer the right tools — and
it makes a clean seam for dividing work across agents.

- **Web + app layer — Next.js (App Router) + TypeScript.**
  Chat UI, account/auth (NextAuth), sessions, quota gate, billing later, and a thin app
  API the browser talks to. Where "easy to build, looks good, handles accounts/passwords
  cleanly" lives. Deploys to Vercel.

- **Engine — Python (FastAPI).**
  Riot Service (proxy + cache + rate-limit governor), Match Digest extraction (pandas/numpy
  over timeline frames), knowledge/RAG layer, LLM orchestration. The "rigorous backend +
  special context," and the right home to grow embeddings / fine-tuning later without a
  rewrite.

- **Boundary:** Browser → Next.js → Python engine (internal API). The browser never
  touches the engine directly. **The Riot API key and all coaching logic live in the
  Python service**, never in the web layer or the client.

### 9.1 Prototype API bridge

This is the first v1 web → engine integration. It is intentionally small and keeps the
same hard boundary: browser talks to Next.js; Next.js talks to the Python engine.

**Browser-facing route**
- `POST /api/chat` (Next.js)
- Request:
  ```json
  {
    "message": "What is the one fix?",
    "history": [{ "role": "user", "content": "Review this game" }],
    "matchId": "optional cached digest id",
    "conversationId": null,
    "tier": 1,
    "model": "haiku",
    "useDemoDigest": true,
    "analyzeRiot": false,
    "riot": { "gameName": "Alvarez", "tagLine": "stbc", "platform": "la1", "index": 0 }
  }
  ```
- Response: `{ "reply": string, "source": "llm" | "local_fallback" | "engine_error" | "quota_limit", "matchId": string | null, "conversationId": int | null, "model": string | null }`
- `model` is a dev-only browser override (`haiku` / `sonnet` / omitted for engine default). Consumer
  mode sends tier 1 and omits the model override.
- Engine HTTP 429 quota responses stay HTTP 429 at the browser route, but are rendered as a normal
  `quota_limit` chat message using the engine's friendly `detail` text.
- Routing: Riot payload + `analyzeRiot=true` → `/coach/analyze`; existing chat history →
  `/coach/ask`; otherwise → `/coach`.
- `GET /api/matches` proxies engine `GET /matches`.
- `GET /api/conversations/{conversationId}` proxies engine `GET /conversations/{conversation_id}`
  for DevMode recall/comparison. It returns stored turns only; continuing still happens through
  `POST /api/chat` with the recalled `conversationId`.
- The browser never receives Riot or LLM credentials and never calls the engine directly.

**Internal engine route**
- `GET /health` (FastAPI) → `{ "status": "ok" }`
- `POST /coach` (FastAPI)
- Request:
  ```json
  {
    "message": "Why did I die so much?",
    "match_id": "optional cached digest id",
    "digest": { "optional": "Match Digest object" },
    "use_demo_digest": true,
    "conversation_id": null,
    "tier": null,
    "model": null
  }
  ```
  (`tier`: `1` = free / focused, `2` = paid / deeper; omit to use the engine default `COACH_TIER`.)
- Response:
  ```json
  {
    "reply": "coach response",
    "source": "llm",
    "match_id": "DEMO_kochi_yone_mid",
    "conversation_id": 1,
    "model": "claude:claude-haiku-4-5-20251001"
  }
  ```
- Digest resolution order: explicit `digest` → local cached `{match_id}_digest.json` →
  sanitized demo digest when `use_demo_digest` is true.
- If `ANTHROPIC_API_KEY` or `GEMINI_API_KEY` is configured in `engine/.env`, the engine
  calls the selected LLM provider through `LLMProvider`. If no LLM key is configured, it
  returns a deterministic digest-based fallback so the UI remains testable.
- Next.js uses `KOCHI_ENGINE_URL` (default `http://127.0.0.1:8000`). During iteration it
  surfaces engine errors to the chat UI instead of silently masking them with a web mock,
  so Riot ID, match ID, cache, and provider failures are visible to testers.

#### Additional engine routes (iteration / evaluation)

Built on the same boundary. All live in `engine/api.py`; shared logic is in
`engine/coaching_service.py`. Same `CoachResponse` shape everywhere:
`{ "reply": string, "source": "llm" | "local_fallback", "match_id": string | null,
"conversation_id": int | null, "model": string | null }`. (`model` = the `provider:model`
that produced the reply, e.g. `"claude:claude-haiku-4-5-20251001"`; `null` for the local
fallback — dev visibility for the model A/B. Requests accept optional `tier` and `model` overrides.)

- `GET /matches` → `{ "matches": [{ match_id, champion, role, win, kda }] }`.
  Lists cached digests so a tester can re-coach any pulled game by `match_id`.
- `GET /conversations/{conversation_id}` → `{ id, puuid, match_id, created_at,
  messages: [{ id, role, content, created_at }] }`. Dev/evaluation read path for recalling
  stored coaching threads by conversation id. It does not spend quota or call the LLM.
- `POST /coach/ask` — follow-up Q&A with conversation memory. Body = the `/coach` body
  **plus** `"history": [{ "role": "user"|"assistant", "content": string }]`. The digest is
  injected as grounding context; the conversation (`history` or server-side memory) +
  `message` drive a multi-turn conversation anchored to that one game.
- `POST /coach/analyze` — pull a **real** ranked game by Riot ID and coach it.
  - Request: `{ "game_name", "tag_line", "platform"?, "index"?=0, "message"? }`
    (`index` 0 = most recent ranked game).
  - Resolves Riot ID → PUUID → match IDs → digest. **Reuses the cache** — a match already
    in `fixtures/{match_id}_digest.json` is never re-fetched (§5 / §10.2). Needs `RIOT_API_KEY`.

**Provider selection** (`coaching_service.select_provider`): `COACH_DISABLE_LLM=1` forces
the local fallback; else `COACH_PROVIDER` (`claude`|`gemini`) if its key is set; else auto
(Anthropic key → Claude, then Gemini key → Gemini, else local fallback).

**Coaching depth & addressing** (`coaching_service.resolve_tier` / `resolve_is_owner`,
woven into the system prompt by `coach._context_block`):
- **Tier** — a **review-richness** lever, not the commercial paywall (§8). `1` (free): the coach
  works the single highest-leverage leak from the player's own data, plus the lightweight team
  summary. `2`: surfaces the deeper `team_context` the digest now carries (schema 1.2 — lane
  outcomes, jungler impact, enemy team). Set per request (`tier`) or via `COACH_TIER`. The coach is
  forbidden from inventing data it wasn't handed — `KNOWLEDGE_BASE.md §4` — so on an older digest
  with no `team_context`, tier 2 simply matches tier 1.
- **Owner vs. scouted** — `OWNER_PUUID` marks the owner's account. The owner's games are
  coached in the second person ("you") and feed the owner's profile; any other looked-up
  account is **scouted** — coached in the third person and kept out of the owner's history.
  Unset = every game treated as the owner's own (today's behavior). This is the beta stand-in
  for per-user auth; at M2 "owner" becomes the logged-in `User` (§7), not an env value.

**Error behavior:** when a provider *is* configured but the LLM call fails (rate limit, bad
key, network), the engine returns **HTTP 502** with the error detail rather than silently
substituting the local fallback — so model evaluation isn't masked. The local fallback is
reserved for the deliberate no-key / `COACH_DISABLE_LLM` case. (Next.js still degrades to its
web mock on any non-OK engine response.)

**Quota (per-player daily caps — `engine/quota.py`):** keyed on `puuid` (the beta identity),
two counters per UTC day — coaching questions (`QUOTA_QUESTIONS_PER_DAY`, default 25) and Riot
match pulls (`QUOTA_MATCHES_PER_DAY`, default 5; cache hits don't count). Over a cap, coaching
endpoints return **HTTP 429** with a friendly `detail` ("You've hit today's limit…"). This is
the launch spend cap *and* the Riot rate-limit valve. `COACH_QUOTA_DISABLED=1` turns it off
(tests / local dev). Web should render a 429 as a friendly limit message, not the generic mock.

**Persistence & server-side memory** (`engine/db/`, SQLAlchemy → §7):
- Every coaching call **writes through** to the DB: upsert `Player`, cache the `MatchDigest`,
  and append the user + assistant turns as `Message`s on a `Conversation`. All best-effort —
  a DB failure is logged and never blocks the coaching reply.
- `conversation_id` (optional in the request, always in the response) is how a thread
  continues. **If provided**, the engine loads that conversation's history from the DB
  (server-side memory) and ignores client `history`. **If omitted**, it opens a new
  conversation, uses any client-sent `history`, and returns the new id to thread next time.
  The current web layer still sends client `history`; adopting `conversation_id` makes memory
  durable (survives refresh) without changing the response shape.

- **DB:** Postgres (Supabase or Neon) — shared by both layers.
- **Cache / rate-limit state:** Redis (or a Postgres table for v1).
- **LLM:** provider-agnostic `LLMProvider` interface; **default v0.1 model: Gemini Flash**
  (cheap/fast, strong when grounded), route stronger models for paid tiers later. The coach
  **reasons over grounded context** (player data + KB), never parametric recall. Google-search
  grounding is a narrow, billed tool reserved for patch/meta freshness — off by default. See
  `engine/KNOWLEDGE_BASE.md`.
- **Knowledge base:** a vector store queried via RAG (the §6 Layer-2 "Knowledge" layer).
  Authored upstream (NotebookLM as refinery), stored/queried by the engine. Not NotebookLM at
  runtime.
- **App auth:** NextAuth (email/OAuth) in the web layer — *app* login, separate from Riot.
- **Deploy:** Vercel (web) + a container host for the Python engine + managed Postgres.
- **Billing (M3):** Stripe, via the US-LLC rail.

**Agent split maps onto the seam:** Codex owns the Next.js web layer; Claude Code + Qwen
own the Python engine.

---

## 10. Non-negotiable constraints (the code must respect these)

1. Riot API key: server-side only, never committed, env-injected.
2. Cache every finished match; never re-fetch processed matches.
3. All Riot calls go through the rate-limit governor.
4. Post-game analysis only — no live-game data that could be a competitive edge.
5. A free tier always exists.
6. No crypto / blockchain / NFT anywhere in the product.
7. Coaching output stays honest, specific, and rank-calibrated — that's the product,
   not a nice-to-have. Features that dilute it don't ship.
