---
name: campus-design-system
description: Visual language for workspace surfaces — tokens, typography, empty states, illustration rules. Use when styling any Campus screen or component.
---

# Campus design system

Authority: "The system now" in `docs/design/DESIGN_SYSTEM.md`. An app at app size, made of
glass: 36px screen names over quiet 14px rows, one 68px number, loud shapes (pills, 28–36px radii),
accent only for progress, choice and today. Anti-patterns: explanatory subtitles, layout that shifts on click, icons that tilt, day accents on the dark theme, olive or dark-yellow fills, coloured glass edges, poster-size or all-caps type, SaaS
dashboard, stat-card soup, purple gradients, glass stacked on glass.

## Rules that bite

- No description under a title or a control. Text that stays: academic facts, unknown data,
  irreversible consequences.
- A click never moves what is already on screen: float it, or use `translate`.
- Motion on arrival (`rise`, `bar-fill`, `--stagger`), never decoration on hover.
- Tokens only: sizes, weights, corners, shadows, durations and colours live in
  `src/styles/tokens.css`; `foundation.test.ts` fails on anything invented elsewhere.
- Controls are styled from the element (`controls.css`): write `<input>`, `<select>`,
  `<input type="checkbox" role="switch">` bare. `data-bare` only when the component draws the
  frame. Never `window.confirm`, `type="date"` or a custom tooltip.
- Lists live in `.pane.pane-rows`; row actions get `.reveal`.
- Glass comes from `src/components/glass` (`Backdrop`, `GlassFill`, `FocusOrb`), one big pane per
  screen; lists and tables sit on the page with hairlines. The backdrop is a lit cloth: never
  draw figures or colour blobs on it.
- A status is its mark (`academic-status-vocabulary.tsx`); pills around it stay neutral.
- A form starts as one line that fills its controls; what the student touched wins.
- Springs (`--spring-*`) move things, `--duration-quick` fades change them; both respect
  `prefers-reduced-motion`.
- Unknown academic data is carried by TEXT, never color alone
  ("no publicó las correlatividades…"). This is a regression-tested product
  claim, not a style choice.
- Empty states: small editorial line-art SVG (books, folders, index cards),
  `currentColor` so theme-aware, `aria-hidden` (decorative), ALWAYS with a next
  action. No stock-illustration flooding.
- Editor body is the most-read text in the app: reading size (0.9375rem+),
  line-height ≥1.6, measure ≤72ch, centred column.
