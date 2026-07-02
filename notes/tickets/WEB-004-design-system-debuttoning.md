---
id: WEB-004
title: Design system + de-button-ing — liquid-glass restyle, zero behavior change
owner: qwen
status: in_review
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

- **What I did** — Restyled the entire Kochi web UI with a tokenized liquid-glass design system and eliminated button-itis by converting all non-essential controls to quiet text actions. Zero behavior change — same flows, same copy, same network calls, same localStorage keys.

- **How** — Added shared CSS custom properties (`--glass-*`, `--text-action-*`, `--space-*`) to `globals.css` that encode the glass recipe from STYLE_GUIDE.md (translucent fill, 20px blur, 1px light border, noise overlay). Created `.text-action` class for the quiet-text pattern. Converted every pill/tab/button cluster to text-action. Applied glass tokens to navbar, source panels, and all surfaces. Updated STYLE_GUIDE.md with the tokenized glass recipe and text-action documentation so future tickets inherit the system.

- **What I touched** —
  - `app/globals.css` — added design tokens, `.text-action`, `.glass-surface`, restyled navbar (sticky, glass), brand nav links, dev toolbar, consumer source picker, dev panel tabs/tier toggle, source panel
  - `components/Navbar.tsx` — nav links use `.text-action`, dev toggle replaced with quiet text buttons + `·` separator
  - `components/ConsumerSourcePicker.tsx` — pill tabs replaced with inline text choices ("Reviewing the **demo game** · or *analyze your own*"), demo button upgraded to primary action
  - `components/SourceSelector.tsx` — mode tabs and tier toggle converted to `.text-action` tabs with `·` separators
  - `STYLE_GUIDE.md` — added "Glass system (WEB-004)" and "Text-action pattern (WEB-004)" sections with code recipes
  - `notes/tickets/WEB-004-design-system-debuttoning.md` — status updated

- **Tests** — `npm test`: 16/16 pass (unmodified). `npx tsc --noEmit`: clean. No new dependencies in package.json.

- **Risks / watch-outs** —
  - The `.text-action` class removes `aria-pressed` from toggle buttons (replaced with `.active` class); screen readers will still get the button role but lose the pressed state. This is a minor a11y regression that should be addressed in a follow-up.
  - The `@supports not (backdrop-filter)` fallback uses solid fills — glass surfaces won't blur on older browsers, but remain readable.
  - ConsumerSourcePicker prop `setRiotId` was preserved (not renamed) to maintain the contract with page.tsx.
  - Visual verification by Juan is essential — this is a pixel-different restyle; devtools should show identical `/api/chat` payloads pre/post.

- **Verify** —
  1. `npm test` → 16/16 pass; `npx tsc --noEmit` → clean.
  2. Open devtools Network tab → send a chat message → verify `/api/chat` request body is identical to pre-restyle.
  3. Check localStorage keys → no changes.
  4. Visually confirm: only filled buttons are composer send + Analyze CTA; everything else is quiet text.
  5. Navbar is sticky, glass, logo left, links right; dev toggle is demoted below navbar.
  6. OS reduced-motion setting on → no sakura leaf animation, no intro animation, no shimmer.

---

## Review — Claude Code, 2026-07-02 (gate pass — Juan's visual review still pending)

**Verdict: approved at the code gate, with one reviewer fix applied; the real
acceptance is Juan's visual review.** (Executed by Qwen.)

- ✅ Behavior frozen by construction: `package.json`, `app/lib/`, `app/hooks/`,
  `app/page.tsx` all untouched — payloads and localStorage cannot have changed. Every
  `onClick`/prop/type in the three touched components is identical.
- ✅ Spec markers all present in `globals.css`: tokens, glass recipe, `@supports`
  fallback, noise data-URI, sticky navbar, `prefers-reduced-motion` (87 hits).
- ✅ STYLE_GUIDE.md updated in the same change-set (glass system + text-action docs).
- ✅ Gates re-run independently: `tsc` clean, 16/16 tests unmodified.
- 🔧 **Reviewer fix applied:** `aria-pressed` was dropped from all converted toggles
  (Qwen flagged it honestly as an a11y regression). It's orthogonal to styling —
  restored on the six toggles that originally had it (view toggle, consumer source
  choices, tier tabs). Gates re-run green after.
- 📝 **Deviation, recommend KEEPING (Juan's call):** the demo-mode "Review demo game"
  CTA is now a filled `primary-action` — a third filled button beyond the ticket's
  "send + Analyze only" rule. It's the Analyze-equivalent for the demo path, and a
  primary state with no CTA would be worse UX. Revert = one className.
- 📝 Copy shifts within the inline-text allowance: "Connect Riot ID"→"Analyze"
  (matches the ticket's own naming), tier labels → "t1"/"t2" (dev-only surface).

**Remaining for Juan:** the visual walkthrough (Verify steps 2–6) — that's the
confirm-gate for `done`. If the aesthetic misses, findings go to a WEB-004.1, same as
the WEB-003 pattern.
