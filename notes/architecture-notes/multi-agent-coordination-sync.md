---
title: Multi-Agent Coordination + Bidirectional Sync Architecture
status: proposed
date: 2026-07-01
owner: Juan
related: [[agent-observability]], [[notion-api-limits]]
---

# Multi-Agent Coordination + Bidirectional Sync Architecture

## Problem Statement

Currently:
- **Notion API bottleneck:** Agents query Notion repeatedly to find tickets → hits 3-4 calls/sec rate limit
- **No visibility into agent work:** Juan can't see real-time status or detect loops
- **Limited remote access:** Juan can't interrupt/command agents from phone
- **Sync friction:** Notion and Obsidian are separate systems; changes don't propagate

Goal: Agents work offline (fast), Notion stays as cloud mirror (accessible on phone), Juan gets real-time agent comms.

---

## Proposed Architecture

### System Overview

```
┌────────────────────────────────────────────────────────────────┐
│                     KOCHI AI AGENTS SYSTEM                     │
├────────────────────────────────────────────────────────────────┤
│                                                                │
│  LOCAL (on development machine):                             │
│  ┌──────────────────────────────────────────────────────┐    │
│  │ Obsidian Vault                                       │    │
│  │ • notes/tickets/TICKET-*.md (agents read these)     │    │
│  │ • Local copy: always available, zero API cost       │    │
│  └──────────────────────────────────────────────────────┘    │
│         ↑                                          ↓          │
│         └──── Bidirectional Sync Script ──────────┘          │
│              (runs every 10–30 seconds)                      │
│         ↑                                          ↓          │
│  ┌──────────────────────────────────────────────────────┐    │
│  │ Coordinator (Agent Hub)                              │    │
│  │ • Spawns/manages agent instances                     │    │
│  │ • Fetches tickets from Obsidian (local, no API)     │    │
│  │ • Monitors agent status (loop detection)             │    │
│  │ • Sends updates → Discord webhook                    │    │
│  └──────────────────────────────────────────────────────┘    │
│                                                                │
│  CLOUD (accessible from anywhere):                           │
│  ┌──────────────────────────────────────────────────────┐    │
│  │ Notion Workspace (read-only mirror)                  │    │
│  │ • Juan edits here on phone                           │    │
│  │ • Changes sync back to Obsidian                      │    │
│  │ • Visible dashboard for stakeholders                 │    │
│  └──────────────────────────────────────────────────────┘    │
│                                                                │
│  COMMS (real-time agent monitoring & control):               │
│  ┌──────────────────────────────────────────────────────┐    │
│  │ Discord Server                                       │    │
│  │ • #agent-status (live feed of agent work)           │    │
│  │ • Agent threads (per agent: status, logs, context)  │    │
│  │ • Commands: @coordinator pause claude-code           │    │
│  └──────────────────────────────────────────────────────┘    │
│                                                                │
└────────────────────────────────────────────────────────────────┘
```

---

## Components

### 1. Bidirectional Sync (Obsidian ↔ Notion)

**Purpose:** Keep Obsidian as source of truth while Notion serves as a cloud mirror Juan can edit.

**How it works:**

```
Cycle (runs every 10–30 seconds):
  1. Poll Obsidian .md files for changes (check mtime)
  2. If changed → push to Notion via API
  3. Poll Notion database for changes (check last_updated)
  4. If changed → pull back to Obsidian .md
  5. Resolve conflicts (Juan's Notion edit wins; log it)
```

**Ticket structure (Obsidian):**

```markdown
---
id: TICKET-001
owner: claude-code
status: ready  # backlog | ready | in_progress | in_review | done | blocked
priority: p0
assigned_at: 2026-07-01T10:30:00Z
last_updated: 2026-07-01T14:22:00Z
---

# Implement digest extractor refactor

## Spec
- Extract Match Digest logic into separate module
- Handle v1.0, v1.1, v1.2 schema versions
- Add 5 unit tests

## Dependencies
- [[conversation-id-durable-memory]]

## Notes
- Use pandas for timeline processing
- Cache digests by match_id forever
```

**Data sync:**
- Obsidian `.md` frontmatter ↔ Notion database properties (1:1 mapping)
- Sync script handles conflict resolution (Juan's edit → Notion takes precedence)
- Agents always read from Obsidian (no API calls during ticket lookup)

**Benefits:**
- Zero API calls for agents during ticket lookup
- Juan can edit on phone; agents see changes within 30s
- Notion stays a live dashboard (stakeholders can view)
- Offline-first: agents work even if Notion is down

---

### 2. Agent Coordinator (Orchestration Hub)

**Purpose:** Centralize agent management, status tracking, and loop detection.

**How it works:**

```python
# coordinator.py (runs continuously or per session)

agents = {
    "claude-code": AgentInstance(name="claude-code", role="engine/architecture"),
    "codex": AgentInstance(name="codex", role="web-layer"),
    "qwen": AgentInstance(name="qwen", role="scripts/infra"),
}

while True:
    for agent in agents.values():
        # 1. Fetch next ticket (from local Obsidian, zero API cost)
        ticket = agent.fetch_next_ticket(status="ready", owner=agent.name)
        
        if not ticket:
            agent.log("No tickets assigned. Idle.")
            continue
        
        # 2. Move ticket to in_progress
        ticket.update_status("in_progress")
        notify_discord(f"🚀 {agent.name} starting {ticket.id}")
        
        # 3. Execute agent work
        start_time = time.time()
        result = agent.work(ticket)  # Returns: done | blocked | error | loop_detected
        elapsed = time.time() - start_time
        
        # 4. Detect loops (work takes >30min and isn't done?)
        if elapsed > 1800 and result != "done":
            notify_discord(f"⚠️ {agent.name} LOOP DETECTED on {ticket.id} (30min, status={result})")
            notify_juan_whatsapp(f"Agent {agent.name} stuck on {ticket.id}")
            ticket.update_status("blocked")
            agent.pause()  # Stop the agent
            continue
        
        # 5. Update ticket status based on result
        ticket.update_status(result)
        
        # 6. Report to Discord
        notify_discord(f"✅ {agent.name} {result} on {ticket.id}")
        
        # 7. Sync back to Notion (via background sync script)
    
    time.sleep(5)  # Poll for new tickets every 5s
```

**What it tracks:**
- Agent status: idle, working, paused, error
- Ticket progress: time elapsed, loops detected
- Work history: completed tickets, blocked tickets, errors
- Loop detection: if agent.status_unchanged_for(minutes=30) → alert

**Benefits:**
- Single source for agent management
- Real-time visibility into all agent work
- Automatic loop detection + escalation to Juan
- No agent is a black box

---

### 3. Discord Integration (Real-Time Comms & Control)

**Purpose:** Juan monitors agents in real-time and can issue commands.

**Channel structure:**

```
Discord Server: Kochi AI
├── #agent-status (feed)
│   └─ 🚀 claude-code starting TICKET-001
│   └─ ⚠️  codex LOOP DETECTED on TICKET-003 (25min)
│   └─ ✅ qwen done TICKET-005
│
├── #claude-code (agent thread)
│   └─ Status: in_progress (5m elapsed)
│   └─ Ticket: TICKET-001
│   └─ Context: engine refactor
│   └─ Last message: "Extracting digest logic..."
│
├── #codex (agent thread)
├── #qwen (agent thread)
│
├── #commands (for Juan)
│   └─ Commands: pause <agent>, resume <agent>, skip <ticket>, report
└── #alerts
    └─ Critical: agent loops, errors, quota limits
```

**Agent → Discord (automated):**

```python
# In coordinator.py
def notify_discord(message: str, agent_name: str = None):
    """Post status update to Discord."""
    if agent_name:
        channel = f"#{agent_name}"  # agent's thread
    else:
        channel = "#agent-status"  # main feed
    
    discord_webhook.post(channel, message)

# Examples:
notify_discord("🚀 Starting TICKET-001 (web auth refactor)", "claude-code")
notify_discord("⚠️ claude-code LOOP DETECTED (30min)")  # goes to #alerts
```

**Discord → Agent (via bot):**

```
Juan in Discord:
  "@coordinator pause claude-code"
  
Discord bot reads command:
  → Updates Obsidian: ticket.status = "paused"
  → Updates coordinator state
  → Agent checks status, sees "paused", stops
  → Posts: "✅ claude-code paused"

Juan:
  "@coordinator resume claude-code"
  → Status = "in_progress"
  → Agent wakes up, resumes
```

**Commands supported:**
- `pause <agent>` — Stop agent mid-work (tickets remain in_progress)
- `resume <agent>` — Resume paused agent
- `skip <ticket>` — Mark ticket as skipped, move to next
- `report` — Print all agent statuses + pending tickets
- `force-fail <ticket>` — Mark ticket as errored (for unrecoverable blocks)

**Benefits:**
- Juan has full visibility without checking multiple dashboards
- Can interrupt agents in real-time (no waiting)
- Automatic escalation on loops (no silent failures)
- Command history in Discord (audit trail)

---

## Implementation Phases

### Phase 1: Bidirectional Sync ✅ (Start here)

**Goal:** Get Notion off the critical path. Agents read from Obsidian.

**Deliverables:**
- `sync_obsidian_notion.py` (~150 lines)
  - Watches Obsidian `notes/tickets/` for changes
  - Pushes to Notion every 10s
  - Pulls from Notion every 30s
  - Handles conflicts (Juan's Notion edit wins)
- Ticket schema (frontmatter template)
- Obsidian folder structure (`notes/tickets/`)

**Time:** ~1–2 hours
**Complexity:** Low
**Blockers:** None
**Verify:** 
- Change a ticket in Obsidian → appears in Notion within 10s
- Change a ticket in Notion → appears in Obsidian within 30s

---

### Phase 2: Agent Coordinator + Status Reporting

**Goal:** Get real-time visibility into agent work + loop detection.

**Deliverables:**
- `coordinator.py` (~200 lines)
  - Spawns agents, manages ticket lifecycle
  - Detects loops (time-based + status-unchanged)
  - Logs all activity
- Discord webhook integration
  - Posts agent status to Discord channel

**Time:** ~2–3 hours
**Complexity:** Medium
**Blockers:** Discord server + webhook URL setup
**Verify:**
- Start coordinator, agents get tickets, Discord shows live updates
- Let an agent run for 30+ min, see loop alert

---

### Phase 3: Discord Bot + Commands

**Goal:** Juan can pause/resume/skip agents without code.

**Deliverables:**
- Discord bot (discord.py, ~150 lines)
  - Listens for commands in #commands
  - Updates Obsidian ticket state
  - Posts confirmation back to Discord
- Command handlers: pause, resume, skip, report

**Time:** ~2–3 hours
**Complexity:** Medium
**Blockers:** Discord bot token (easy to get)
**Verify:**
- Type `@coordinator pause claude-code`, agent stops within 5s
- Type `@coordinator resume claude-code`, agent resumes

---

### Phase 4: WhatsApp Integration (Optional)

**Goal:** Critical alerts (loops, errors) reach Juan immediately.

**Deliverables:**
- Twilio integration (~50 lines)
- Alert rules: loop detected → WhatsApp
- Two-way: Juan can reply "resume" → agent wakes up

**Time:** ~1–2 hours (after Phase 3)
**Complexity:** Low (mostly config)
**Cost:** ~$0.01–0.05 per message (Twilio)
**Verify:**
- Trigger a loop, get WhatsApp alert

---

## Data Flows

### Ticket Lifecycle

```
Juan creates ticket in Obsidian:
  notes/tickets/TICKET-001.md (status: ready)
       ↓ (sync script, 10s)
  Notion: TICKET-001 (status: ready)
       ↓ (Juan sees on phone, can edit)
  
Coordinator polls:
  Reads Obsidian (zero API calls)
  Assigns to claude-code
  Updates: status = in_progress
       ↓ (sync script, 10s)
  Notion shows status update
       ↓ (Juan sees on phone)
  
Agent works (claude-code):
  Posts to Discord: "🚀 Starting work"
  Executes task
  Posts: "✅ Done"
       ↓ (coordinator reads agent output)
  
Coordinator updates:
  status = done
       ↓ (sync script, 10s)
  Notion: TICKET-001 marked done
  Discord: "✅ claude-code done TICKET-001"
       ↓ (Juan sees everywhere)
```

### Loop Detection Flow

```
Agent runs for >30min without finishing:
  Coordinator detects: elapsed_time > 1800s && status != "done"
       ↓
  Discord: ⚠️ claude-code LOOP DETECTED on TICKET-001 (25min)
  WhatsApp: "Agent claude-code stuck on TICKET-001"
       ↓
  Juan can immediately:
    • Type: @coordinator pause claude-code
    • Check Discord logs for context
    • Manually intervene / update ticket
```

---

## Trade-offs & Assumptions

| Aspect | Choice | Why |
|--------|--------|-----|
| **Ticket source of truth** | Obsidian (local) | Fast for agents, low API cost, offline-first |
| **Cloud mirror** | Notion | Juan can edit on phone; stakeholders see live board |
| **Agent comms** | Discord | Real-time, good for logs, integrations mature |
| **Sync cadence** | 10–30s | Fast enough for real-time feel, low overhead |
| **Loop detection** | Time-based (30min) | Simple, reliable; can adjust threshold |
| **Conflict resolution** | Juan's Notion edit wins | Assumes Juan changes are intentional |

**Assumption:** Tickets don't change *that* often mid-work. If Juan updates Notion while an agent is working, there's a brief window (~30s) where the agent hasn't seen it. Acceptable for async work.

---

## Implementation Order

1. **Week 1:** Sync script (Phase 1) — unblocks API rate limit
2. **Week 2:** Coordinator + Discord (Phase 2–3) — visibility + control
3. **Week 3:** WhatsApp (Phase 4) — alerts on critical issues

---

## Questions for Orchestrator

1. **Conflict resolution:** When Juan edits a ticket in Notion and the agent edits the same ticket in Obsidian (rare), should Juan's change win? Or should we require a merge?

2. **Loop threshold:** 30 minutes before declaring a loop? Too aggressive / too lenient?

3. **Agent pause behavior:** When Juan pauses an agent, should the current ticket stay `in_progress` or move to `paused`?

4. **Discord access:** Should all team members see the agent status channel, or just Juan?

5. **Scaling:** If we grow to 10+ agents, does the coordinator run as a single process, or should each agent be independent + report to a central hub?

---

## Related Notes

- [[agent-observability]] — why visibility matters
- [[notion-api-limits]] — the API rate limit problem this solves
- [[obsidian-as-ticket-source]] — why local-first works here

---

**Status:** Proposed  
**Next Step:** Review with orchestrator, finalize Phase 1 spec, start implementation  
**Owner:** Juan (decision) + Juan/Claude Code (implementation)
