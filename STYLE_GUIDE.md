# STYLE_GUIDE.md

> Visual identity rules for Kochi UI work. Read this before changing `app/`,
> `components/`, or any user-facing web copy/layout. `ARCHITECTURE.md` still
> owns product contracts; this file owns the look and feel.

## Brand Feel

Kochi should feel like a focused, honest League of Legends coach in a dark chat
room: calm, sharp, personal, and alive. It is not a stats dashboard and not a
marketing landing page. The chat is always the main experience.

Use depth, glow, glass, and generous padding to make the interface feel premium,
but keep the surface practical. The player should see one clear place to talk to
the coach.

## Core Palette

Use these as the source colors for UI tokens.

| Name | Hex | Usage |
| --- | --- | --- |
| Ink Black | `#000000` | Page background, deepest panels |
| Graphite | `#3B3B3B` | Dark ramps, subtle borders, neutral shadows |
| Sakura Pink | `#FFB7C5` | Primary brand color, glow, highlights |
| Japan Red | `#BC002D` | Strong accent, danger/edge, rare emphasis |
| White | `#FFFFFF` | Logo contrast, highest-emphasis text |
| Warm Brown | `#3C2525` | Optional warm accent for shadows and depth |

Supporting tones can be derived from black to graphite. Avoid turning the UI into
a single flat pink-on-black theme; use red, warm brown, graphite, and white to
keep the palette dimensional.

## Typography

- Logo and display titles: `Cal Sans`.
- Body, chat, buttons, and controls: `Nunito`.
- Keep letter spacing at `0`.
- Do not scale text with viewport width. Use clamp ranges only where text is
  genuinely display-sized and verify it does not collide on mobile.

Current web fonts:

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cal+Sans&family=Nunito:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
```

## Surfaces

- Cards and framed UI use `8px` radius unless an existing component already needs
  a pill shape.
- Use liquid-glass treatment for nav, chat frame, composer, and compact controls:
  translucent dark fills, soft border highlights, inset light, and blur when safe.
- Shadows should create vertical depth, not muddy blobs:
  - Large frame shadow: black with low alpha plus a sakura glow layer.
  - Text glow: sakura or white, subtle enough to preserve readability.
  - Interactive controls: slight lift on hover, no layout shift.

## Glass system (WEB-004)

All glass surfaces share a single tokenized recipe defined in `app/globals.css`:

```css
/* Shared tokens */
--glass-fill: rgba(10, 10, 12, 0.65);       /* translucent dark base */
--glass-blur: 20px;                          /* backdrop blur intensity */
--glass-border: rgba(255, 255, 255, 0.08);  /* 1px edge highlight */
--glass-border-top: rgba(255, 255, 255, 0.14); /* top-weighted light edge */
--glass-noise: url("data:image/png;...");    /* 2–3% monochrome overlay */

/* Applied via .glass-surface or hand-crafted per component */
background:
  radial-gradient(circle at 14% 0%, rgba(255, 183, 197, 0.08), transparent 30%),
  linear-gradient(180deg, rgba(255, 255, 255, 0.04), rgba(255, 183, 197, 0.01) 50%, rgba(0, 0, 0, 0.12)),
  var(--glass-fill);
border: 1px solid var(--glass-border);
border-top-color: var(--glass-border-top);
backdrop-filter: blur(var(--glass-blur)) saturate(130%);
box-shadow:
  0 1rem 2.5rem rgba(0, 0, 0, 0.28),
  0 0 2rem rgba(255, 183, 197, 0.06),
  inset 0 1px 0 rgba(255, 255, 255, 0.06);
```

**Reduced-motion fallback:** `@supports not (backdrop-filter: blur(1px))` uses a
solid dark fill at `rgba(16–18, 14–16, 16–18, 0.92–0.94)` — no blur, no transparency.
Every glass component must include this fallback.

**Noise overlay:** a tiny inline PNG data URI (`--glass-noise`) applied as a
`::before` pseudo-element with `opacity: 0.02` and `mix-blend-mode: overlay`.
Makes glass feel tangible, not flat.

## Text-action pattern (WEB-004)

Replace button-itis (pill borders, fills, layout shift) with quiet text that
brightens on hover. One class: `.text-action`.

```css
.text-action {
  display: inline-flex;
  border: 0;
  background: transparent;
  color: rgba(255, 255, 255, 0.65);
  font-weight: 600;
  transition: color 160ms ease, text-shadow 160ms ease;
}
.text-action:hover, .text-action:focus-visible {
  color: rgba(255, 255, 255, 0.95);
  text-shadow: 0 0 0.5rem rgba(255, 183, 197, 0.25);
}
.text-action.active {
  color: var(--sakura);
  text-shadow: 0 0 0.5rem rgba(255, 183, 197, 0.25);
}
```

**Where it applies:** nav links, dev/consumer toggle, source picker choices,
dev panel mode tabs, tier tabs, A/B tabs. No borders, no fills, no layout shift.

**Only filled buttons remaining:** composer send button (sakura accent) and the
Analyze CTA after Riot ID entry. Everything else is text-action.

## Navbar

Floating glass bar, `position: sticky; top: 0`. Logo on the left, navigation
links (Blog, Dashboard) as `.text-action` on the right. Dev controls (consumer/dev
toggle) live below the navbar as demoted quiet text — they must not visually
compete with the navbar in the consumer UI.

The navbar uses the full glass recipe with a subtle noise overlay. Once content
scrolls underneath, the glass blur keeps the nav readable while maintaining
depth.

## Chat UI

The chat window should feel deep and alive: layered dark gradients, a faint
sakura highlight, clean bubbles, and a strong composer. The coach's words are
the product, so message readability wins over decoration.

Do not add dashboard panels, large stats cards, or generic feature explainer
text to the first screen. If a visual element does not make the coaching feel
sharper, more honest, or more personal, leave it out.

## Experimental Ambience

Sakura leaves and entrance animation are allowed as visual experiments. They must
respect reduced-motion preferences and should be easy to tone down if they
distract from the chat.
