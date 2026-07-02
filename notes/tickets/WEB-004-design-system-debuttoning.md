---
id: WEB-004
title: Design system + de-button-ing — liquid-glass restyle, zero behavior change
owner: unassigned
status: ready
priority: p1
created: 2026-07-02
updated: 2026-07-02
depends_on: []
related: ["[[WEB-003-untangle-chat-ui-monolith]]", "[[WEB-005-chat-sessions]]"]
---

# WEB-004 — Design system + de-button-ing (restyle, ZERO behavior change)

> **Owner:** set by Juan (front-end lane — Qwen is the standing candidate after WEB-003).
> **Contract owner:** Claude Code. **Design contract:** STYLE_GUIDE.md — this ticket makes
> the app actually obey it.
> **Why:** the UI reads "basic": pill buttons everywhere modern apps use quiet text, a
> navbar that doesn't behave like one, flat surfaces where the style guide prescribes
> liquid glass. Inspiration (from Juan): Claude's restraint (text actions, one hero
> element), Cluely's dark glass, Apple Liquid Glass (floating translucent layers).
> **This is WEB-003 in reverse:** that ticket froze behavior and changed structure; this
> one freezes structure AND behavior and changes only the skin.

## Hard rules

1. **Zero behavior change.** Same flows, same copy meaning, same network calls —
   `/api/chat` request bodies byte-identical in devtools. localStorage keys untouched.
2. **No new dependencies.** Pure CSS glass — no Tailwind, no UI kit, no glass library.
3. Existing tests pass unmodified (16/16); `npx tsc --noEmit` clean.
4. Reduced-motion: every new transition/animation respects `prefers-reduced-motion`
   (IntroOverlay models the pattern).
5. Don't touch `VirtualChat.tsx` virtualization logic — style its output only.

## The work

### 1. Design tokens (top of `app/globals.css`, currently 1,391 lines)

CSS custom properties: palette from STYLE_GUIDE.md (`--ink: #000`, `--graphite: #3B3B3B`,
`--sakura: #FFB7C5`, `--japan-red: #BC002D`, `--warm-brown: #3C2525`), radius scale
(8px default), spacing scale, and the **glass recipe** every surface shares:

- translucent dark fill: `rgba(10,10,12,0.55–0.75)`
- `backdrop-filter: blur(18–24px)` + `@supports` solid-fill fallback
- 1px inner light border, top-weighted: `rgba(255,255,255,0.08)`
- 2–3% monochrome noise overlay (inline data-URI PNG) — glass must feel tangible
- soft sakura glow shadow for elevated surfaces

Apply to: navbar, chat frame, composer, dev panels. (The WEB-005 sidebar inherits it.)

### 2. Text-action pattern — kill the button-itis

One class (`.text-action`): quiet `rgba(255,255,255,0.65)` text; hover = brighten +
subtle sakura underline/glow; no borders, no fills, no layout shift. Convert:

- Navbar `Blog` / `Dashboard` links (already text — restyle to spec).
- **Consumer/Dev view toggle** → small corner text, visually demoted (style guide: dev
  controls must not compete with the navbar).
- **`ConsumerSourcePicker`** demo/Riot pill buttons → inline text choice ("Reviewing
  the **demo game** · or *analyze your own*"), Riot ID input revealed on selection.
- **Dev panel switcher** (Iteration/Recall/A/B) → text tabs.

**Real buttons that STAY** (the "necessary" set): composer send + the Analyze CTA after
a Riot ID is entered. Nothing else renders as a filled button.

### 3. Navbar that behaves like a navbar

`components/Navbar.tsx` + CSS only: `position: sticky; top: 0`, full-width floating
glass bar, **logo LEFT** (existing `/askkochilogo.png`), Blog + Dashboard as quiet text
on the right (dead links stay dead — pages are out of scope), scroll-aware: slightly
more opaque once content scrolls underneath.

> Juan once said "logo top right" — STYLE_GUIDE.md and convention say left; left was
> the plan-approved default. If he overrides at review, it's a flex-direction swap.

### 4. Chat frame + composer

Layered dark gradient depth per style guide; glass composer with send as the single
strong accent; message bubbles cleaned for readability first (coach's words are the
product). Sakura ambience stays but must never fight the text.

## Acceptance criteria

- [ ] Pixel-different, behavior-identical: `npm test` 16/16 unmodified, `tsc` clean.
- [ ] Devtools spot-check: `/api/chat` payloads identical pre/post restyle.
- [ ] localStorage keys and shapes untouched.
- [ ] No new deps in package.json.
- [ ] The only filled buttons on screen: composer send, Analyze CTA.
- [ ] Navbar sticky, glass, logo left, links right; dev toggle demoted.
- [ ] Reduced-motion audit passes (OS setting on → no new motion).
- [ ] STYLE_GUIDE.md updated **in the same commit** with the tokenized glass recipe +
      text-action pattern, so future UI tickets inherit the system.

## Out of scope (flag, don't build)

- Chat sessions/sidebar — that's [[WEB-005-chat-sessions]].
- Blog/Dashboard pages, auth, engine anything.
- Copy rewrites beyond what the inline-text conversion requires.

## Process requirements

1. `status: in_progress` → `in_review` + completion report (AGENTS.md §6).
2. Tree left uncommitted — reviewer commits at the gate. Juan's visual review is the
   confirm-gate before `done`.

---

## Completion report (append when moving to in_review — AGENTS.md §6)

- **What I did** —
- **How** —
- **What I touched** —
- **Tests** —
- **Risks / watch-outs** —
- **Verify** —
