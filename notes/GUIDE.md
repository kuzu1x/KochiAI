# Obsidian Note-Taking Guide for Kochi

## The four types of notes you'll create

### 1. **Feedback** — Player observations
**File:** `feedback/YYYY-MM-DD-[slug].md`

When: After a playtesting or product testing session.

Include:
- Context (player tier, what you were testing)
- What happened in the interaction
- What surprised you / what you noticed
- Why it matters for the product
- Next actions / questions for the team
- Links to tickets and related notes

**Example:** [[2026-07-01-mmr-decay-question.md]]

---

### 2. **Learnings** — Patterns & insights
**File:** `learnings/[topic].md`

When: After 3+ feedback notes cluster around a theme, or when you realize something about players or design.

Include:
- What you discovered
- Evidence (which feedback sessions support this?)
- Implication for Kochi
- Confidence level (preliminary vs. validated)

**Example:** [[iron-player-psychology.md]]

---

### 3. **Architecture Notes** — Your design thinking
**File:** `architecture-notes/[feature-or-component].md`

When: While working on tickets, you hit a design question or have a realization about the system.

Include:
- The design question
- What you understand so far
- Your concern or proposal
- Questions for the team
- Status (blocked, in-progress, ready to build, etc.)

**Example:** [[conversation-id-durable-memory.md]]

---

### 4. **Interactions** — Conversations with Claude
**File:** `interactions/[topic-slug].md`

When: You have a meaningful back-and-forth with Claude about the product or architecture.

Include:
- What you asked
- Key takeaways
- Action items that came out
- Link to feedback/architecture notes that prompted the question

**Example:** [[claude-conversation-voice-rewrite.md]]

---

## Daily workflow

**Morning:**
- Glance at `notes/index.md` to see what's active

**After testing:**
- Quick note in `feedback/YYYY-MM-DD-[slug].md`
- Use today's date, keep the title short

**Before moving to a new feature:**
- Write an architecture note in `architecture-notes/`
- Paste the ticket spec and add your questions

**Once per week:**
- Open Obsidian's graph view
- Look for clusters of feedback around the same theme
- If there are 3+ related notes, create a learning note

**When you want Claude's input:**
- Copy a feedback note or link to a note in chat
- After the conversation, log it in `interactions/`

---

## Obsidian tips

**Linking:** Type `[[note-name]]` and Obsidian auto-completes or creates the link.

**Backlinks:** Click on any note and look at "Backlinks" — instantly see what else references it.

**Graph view:** Top-right corner, the network icon. Shows your notes as a graph. Clusters = patterns.

**Search:** Ctrl+Shift+F for global search. Find every mention of "voice" or "consumer mode" across all notes.

**Local graph:** Click the icon in a note's header to see just the notes connected to this one.

---

## Why this matters

You're not writing for an audience. You're **externalizing your thinking** so:

1. **You remember** what you learned and why
2. **Claude sees the pattern** when you share notes in conversation
3. **The team has evidence** when you propose changes (not just "I think…")
4. **Your notes live in git** — they're part of the project history, version-controlled alongside code

---

## Next: Set up your Obsidian vault

Point your vault's directory to `C:\Users\Moi1f\OneDrive\Desktop\KochiAI\notes\` and you're good. Obsidian will read the folders and files automatically.

Start with one feedback note tomorrow. That's it. The system grows from there.
