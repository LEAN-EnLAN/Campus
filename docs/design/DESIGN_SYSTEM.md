# Campus design system

**Status (2026-12-24):** Campus Blue is retired. The section "The system now" is the authority;
the numbered sections below it remain only for what it does not contradict (roles, status never by
colour alone, spacing, breakpoints, lint rules).

## The system now

**One line:** an app at app size, made of glass. Few kinds of thing, generous in shape.

- **Titles have weight, the rest is quiet.** System font everywhere, sentence case; Inter Tight only
  in the wordmark. The name of a screen is 36px, 650, tight, on every screen alike; rows and nav
  14px, section labels 13px; the number of the day, 68px. Capitals are for the wordmark.
- **Nothing explains itself.** No subtitles, no hints under a control, no reason for a feature.
  `PageHeader`, `EmptyState`, `SettingsRow` and `CourseSection` have no description prop on purpose.
  What stays: academic facts and their source, unknown data, and what cannot be undone.
- **Nothing shifts on a click.** Choosing, simulating or opening a card never moves what is already
  on screen: details float over the page, bars sit in room that was always theirs, emphasis uses
  `translate`, never margin or size.
- **Shape is loud.** Pills, 28–40px radii, circles. One big glass surface per screen.
- **Colour is a signal.** Neutral paper and ink; the accent (orange by default) only means
  progress, choice or today. Primary buttons are ink. Four accents, and **the dark theme has its
  own four**: light, soft tints with dark ink on them, never the day's colours on black. Fills never
  land in the olive band (hues 50–140); `palette.ts` skips it.
- **Glass has neutral edges.** White glint, almost no added saturation, no colour fringe.
- **Glass is real.** `src/components/glass`: `Backdrop` paints a folded cloth once, white
  by day and graphite at night, lit from where the hour says: no drawings, no colour glows. `GlassFill` is a pane that refracts it; `FocusOrb` is a ball that
  fills while you study. One WebGL context, no work while nothing moves, drawn at 30 fps only
  while a block runs. Put `<GlassFill />` first inside an element with class `glass` and a radius.
  - Only over the backdrop. Never stack a pane on a pane, never glass behind long text or tables:
    lists sit on the page.
  - Without WebGL, or with reduced transparency, `.glass` in `shell.css` is the fallback. With
    reduced motion the liquid is still.
  - Text over the scene is measured in `scene.test.ts` (axe cannot see a canvas).
- **State is a mark, not a chip.** `academic-status-vocabulary.tsx` owns one 16px drawing per
  status; the colour lives in the mark and the control around it is neutral. Done is grey and
  struck; being taken is underlined.
- **Corners share a centre.** A row inside a card takes the card's radius minus the gap.
- **One line first.** Adding a date, a commitment or a plan starts as a sentence; what it says
  fills controls the student can touch, and a touched control is never overwritten.
- **⌘K goes anywhere.** `search-palette.tsx`: what is next, what is being taken and every section
  with nothing typed; typed, results, and the words themselves as a new date or a question.
  ⌘1–⌘8 are the sections, only in Campus's own window.
- **The sky is Rosario's.** `Backdrop weather` puts clouds, mist and (on Hoy) rain in front of the
  cloth, from Open-Meteo, in the cloth's own tones. It is drawn 3 to 6 times a second
  (rain, 20) and stops in a hidden or unfocused window and with reduced motion. No lightning, no icons, no forecast. Off in Apariencia.
- **The voice is small.** `voice-wave.tsx`: one ink, inside the microphone's own button.
- **Carrera is a tree.** `features/plan`: a tier per year, a node per subject, and only the chosen
  subject's lines lit. Its card floats beside it. Done is grey and struck, being taken underlined.
  _Simular_ plays on the same tree (tap: regularizada, aprobada, back) and never writes.
  `tree-layout.ts` depends on the plan alone, so a status never moves a node.
- **Ajustes** is five sections (Estudio, Carrera, Apariencia, Agentes, Cuenta) of `SettingsGroup` and
  `SettingsRow`: a name and a control. The week is Monday to Friday; a weekend row exists only
  when something falls on it.
- **Folders look like folders.** `note-shelf.tsx`: frosted front, the real notes over the edge.
- **Layout.** Glass rail of 232px (⌘B hides it), content in one 46rem column on Hoy, 52rem on Finales, full
  width where there is a table or a calendar.
- **Text links in a row** take the `tap` utility: 44px to a thumb, same row height.
- **Stillness is `transition: none`**, never a very short duration: WebKit left the rail empty and
  deaf to clicks. Check every screen with reduced motion on.
- **Icons:** `ArtIcon`, 24px, a resting and an active drawing; they never tilt or bounce on hover. No illustrations of people.

- **On a Mac there is no title bar.** The page reaches the top edge and the lights sit in the rail;
  `app/window-chrome.ts` lets the first 52px drag and zoom the window.

Coolvetica cannot be shipped (desktop-only licence); Inter Tight stands in for it.

## 0. How the code is organised

| File                         | Owns                                                                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/styles/globals.css`     | The one entry point: cascade layers, Tailwind, DayFlow, then the imports below **in cascade order**. Nothing else may import a stylesheet. |
| `src/styles/tokens.css`      | Every value in this document: `@theme` (base layer), the **Campus Blue** block, ramp, motion, viewport utilities.                          |
| `src/styles/base.css`        | Element defaults (focus ring, selection, reduced motion), DayFlow skin, keyframes.                                                         |
| `src/styles/campus-blue.css` | The app shell and shared surfaces (`.campus-blue …`: nav, topbar, panels, chips, tables).                                                  |
| `blue-secondary.css`         | Settings and Library surfaces.                                                                                                             |
| `blue-onboarding.css`        | Onboarding and Cloud account entry (`.blue-onboarding`, `.blue-login-*`).                                                                  |
| `blue-startup.css`           | The Local/Cloud picker (`.blue-startup`).                                                                                                  |
| `prompt.css`                 | Local Prompt font-face (OFL, four weights) and the font stack.                                                                             |
| `src/components/ui/*`        | Primitives (section 4).                                                                                                                    |

**Why one graph.** Surfaces used to import their stylesheet from the route that needed it.
Equal-specificity rules then won by _load order_, which depended on which screen you had visited
first (Settings rendered with a 24px different rhythm depending on the path to it). A single
ordered import list makes the cascade a fact of the source, and lets `@shadcn/lint` see every
class (`no-unknown-classes` went from 212 findings to 4).

**Why a "base layer" under Campus Blue.** `@theme` still declares a warm oklch palette and a dark
set. They are not shown (the theme is pinned to light/blue), but `lib/design/palette.ts` derives the
chosen accent from them and the Tailwind utilities (`bg-paper`, `text-ink-muted`) resolve through
the same names. The Campus Blue block re-declares those names for the three full-page surfaces
(`.campus-blue`, `.blue-onboarding`, `.blue-startup`), so **a component never names a colour, only
a role**. Retiring the warm/dark layer is a clean follow-up (section 9).

## 1. Colour

Rule: **a role, not a hue.** Components use `bg-paper-elevated`, `text-ink-muted`, `shadow-floating`;
stylesheets use `var(--…)`. The values, with the reason for each, are in `src/styles/tokens.css` and
nowhere else: one palette, its dark twin and four accents. Fills and lines are ink at a low alpha
(`--color-fill`, `--color-fill-strong`, `--color-rule`), so they sit on white, glass or sky alike.

`src/lib/design/tokens-contrast.test.ts` measures every text, focus and field pair in both themes
with all four accents.

### Status is never colour alone

Unknown or unavailable academic data is **text** ("no publicó las correlatividades…"); product
claim, regression-tested. `data-status` chips pair colour with a label, and non-results change
_shape_: `blocked` is a dashed outline, `unmarked/pending/available` is a hollow ring.

| `SubjectStatus`                    | Chip                        | Dot                 |
| ---------------------------------- | --------------------------- | ------------------- |
| `in_progress`                      | accent-soft / accent-ink    | accent fill         |
| `regularized`                      | warning-soft / warning-ink  | warning-bright fill |
| `passed`, `equivalent`             | success-soft / success-ink  | success fill        |
| `failed`                           | danger-soft / danger        | danger fill         |
| `available`, `pending`, `unmarked` | sunken / ink-muted          | hollow ring         |
| `blocked`                          | transparent, dashed outline | hollow ring         |

## 2. Typography

Ten sizes, four weights, all in `tokens.css` with what each is for. 14px for rows and body, 13px for
secondary text and controls, 16px for what you type or read at length, 36px for the name of a screen,
68px for the number of the day. The system face everywhere; the brand face only in the wordmark.
A label never changes weight between states, so the word does not jump. `time` and `[data-numeric]`
are tabular. Prose ≤ 72ch.

## 3. Shape, light, motion

- **Corners** share a centre: radius of the child = radius of the parent − the gap.
- **Lines** are `--hairline`: one device pixel on a Retina screen.
- **Shadows** are several soft layers under one lamp (`raised`, `button`, `floating`, `overlay`).
- **Springs move, fades change.** `--spring-snap` (a thumb), `--spring-glide` (a sheet, a page),
  `--spring-soft` (the ball) are real springs sampled into `linear()`; each token carries its own
  duration. `motion.css` owns the change between screens, `lib/motion/morph.ts` the ball that grows
  into the block. Things arrive: rows rise in turn (`--stagger`), bars fill, the tree grows from first
  year up. Once, on entering; never on hover. Nothing moves for whoever asked for stillness.
- **Heights** are `--control-sm`, `--control`, `--control-lg`: 44px under a thumb, 30/36/40 under a
  pointer.

## 4. Controls

`src/styles/controls.css` styles the **element**, not a class: every `input`, `textarea`, `select` (and
its open menu), checkbox, radio, switch (`role="switch"`), range, `summary`, `dialog` and `kbd` is ours
the moment it is written. There is nothing to remember and nothing to forget.

- A field whose component draws the frame (composer, ⌘K, the capture line) says `data-bare`.
- `.seg` is one track with one thumb that slides (anchor positioning); the rail uses the same thumb.
- No `window.confirm` (`ui/confirm.ts`), no `type="date"` (`ui/date-field.tsx`), no browser tooltip
  (`ui/tooltips.tsx` takes over every `title`).
- `.pane` is a plain surface on the page; `.pane-rows` puts hairlines between its rows.
  `.workspace-pane` is a full-height one (Calendario, Notas).
- `.reveal`: what you can do to a row appears when you get to it, and is always there under a thumb.

## 5. Patterns

- **Screen:** `.blue-screen` (grid, 24px gap) → `.blue-screen-head` (title, subtitle, one action) →
  content. Title is the page `<h1>`. Onboarding caps its container at 1300px.
- **Panel:** `.blue-panel` white, 1px `rule-soft`, `radius-lg`, 16px pad; `.blue-panel-soft` for the one
  informational panel (accent-soft). Panel head = `h2` + optional count/link. The link
  (`.blue-text-link`) is one short line that never wraps, with a Lucide `ArrowRight`, not a `→` glyph;
  the title is the part allowed to wrap, so keep the link short ("Abrir", "Ver plan").
- **Empty state:** one `Illustration` (decorative when the title already says it, else described),
  one short title, no description, **at most one action**. Dashed `rule`
  box when it replaces a list; borderless (`quiet`) inside a section that has its own heading.
  Every list/detail screen handles loading, empty, populated and error explicitly.
- **Dialog:** title (`h2`, `labelledBy`), fields in a column with 16px gap, `ModalFooter` with Cancel
  (secondary) then the primary. Errors inline under the field and summarised in a live region.
- **Form:** vertical labels above fields, hint below, required marked in the label text. Native
  controls (checkbox, radio) take `accent-accent` rather than an arbitrary `accent-[var(--color-accent)]`.
- **Status:** chip/dot per section 1; the chip always contains the status word.
- **Navigation:** navy `shell` rail on ≥ 768px, bottom bar below; the active item is `aria-current`.

## 6. Imagery

One illustration family: raster, transparent, blue/white, no text, no logos, no people, one subject
per image with a faint orbit ring. Generated (company Codex image tool) and exported by
`scripts/optimize-assets.mjs` from 1280×800 PNG masters to `<name>.webp` (640 px) and
`<name>@2x.webp` (1280 px); backgrounds are 1920 px single files. The registry is the contract: a name
that is not in `illustrations.ts` does not type-check. Placement table and provenance (source,
style family, master SHA-256, bytes): `docs/ux-research/BLUE_ASSET_MANIFEST.md`.

- **Masters stay out of the repo.** Only the exported WebP ships in `public/campus-blue-assets`; the
  manifest's SHA-256 pins the exact PNG each file came from.
- **Raster vs provisional.** 54 slots are raster (STYLE-A: 17 in T5, 37 in T6, Nov 2026). Only the
  four `ambient-*` slots still ship a provisional SVG, flagged `vector: true`: their STYLE-A masters
  are object spots, not 1920×640 bands, and the time-of-day backdrop is a CSS gradient that mounts
  no image. The registry test fails if a file the registry points at is missing **or** if
  `public/campus-blue-assets` holds a file the registry does not point at.
- **Registered but unmounted** (have a raster, no screen yet, reasons in the asset manifest):
  `section-*`, `desktop-app`, `import-plan`, `course-notes-empty`, `courses-finals-empty`.
- **Mount through `<Illustration>`**, never a hand-written `<img src="/campus-blue-assets/…">`: it
  sets intrinsic `width`/`height` (no layout shift), `srcset` 1x/2x, lazy loading (pass `eager` only
  above the fold) and the alt policy (`decorative` when the heading already says it).

Rules: one spot illustration per panel (and one per screen where empty panels stack), 176–240px on
390 and 220–300px on 1440, 64–80px (`icon`) in card headers and menus, never above the primary
action's fold; backgrounds are decorative (`alt=""`) and sit behind opaque panels.

## 6b. Brand

The mark is a **C arc and a dot**: a student (the dot) at the opening of the campus (the C). Two
shapes, no letterforms, no gradient. Approved, hand-built geometry — do not redraw it.

| Source of truth                        | What                                                                                      |
| -------------------------------------- | ----------------------------------------------------------------------------------------- |
| `public/brand/campus-mark.svg`         | The mark on transparent: navy arc + blue dot                                              |
| `public/brand/favicon.svg`             | App icon: white arc + light-blue dot on a navy rounded square (radius 14/64, mark at 78%) |
| `src/components/brand/campus-logo.tsx` | `<CampusLogo tone wordmark>` — the same paths inline (a test pins them to the SVG)        |
| `scripts/build-brand.mjs`              | Favicon set, PWA icons and the 1024 PNG masters in `docs/brand/`                          |

- **Geometry** (64 × 64 frame, group offset `translate(0.4 -2)`): arc of a circle centred at
  (30, 34), radius 20, stroke 9, butt caps, open towards the upper right from (39.39, 16.34) to
  (48.54, 41.49); dot at (50.67, 26.48), radius 7.
- **Colours** (`--brand-*` in `tokens.css`, never a surface role): on light — navy `#10224a` arc,
  blue `#155dd6` dot; on the navy shell — white arc, light-blue `#5b9bff` dot. The app icon
  background is navy `#10224a`, which is also the PWA `theme_color`.
- **Wordmark:** "Campus" in Prompt 600, tracking −0.035em, set at the same size the mark is 1.5×
  of; gap 0.4em. Text, not outlines, so it stays accessible.
- **Clear space:** at least the dot's diameter (14/64 of the mark) on every side; nothing else
  inside it.
- **Minimum size:** 16 px for the mark (the 16 px favicon is the floor). Below 24 px use the mark
  alone, without the wordmark.
- **Icon set:** `favicon.svg` + `favicon.ico` (16/32/48), `apple-touch-icon.png` 180 and
  `icon-maskable-512.png` full-bleed navy (launchers mask them; the maskable mark sits at 70%,
  inside the 80% safe circle), `icon-192/512.png` as drawn. Desktop icons are generated from
  `docs/brand/favicon-1024.png` (`docs/desktop/BUILD.md`).
- **Don't:** recolour outside the two tones (the light tone never goes on navy); rotate, skew or
  stretch; outline, shadow or gradient it; replace the C with a font glyph; close the gap or move
  the dot; set it over an illustration or photo; use it as a bullet or a loading spinner.

## 7. Accessibility floor (non-negotiable)

Semantic landmarks · real `<button>`/`<a>` · every control has an accessible name · visible focus
everywhere (2px `focus` ring) · dialogs trap and restore focus · live regions for async feedback ·
`prefers-reduced-motion` honoured · colour never the only signal · contrast per section 1 (tested).

## 8. Enforcement

- `src/lib/design/foundation.test.ts` fails, naming the line, on a size, weight, corner, duration,
  curve or hex written outside `tokens.css`, on a variable that does not exist, and on a control left
  for the browser to draw. The public landing page is outside it: its own design, still to be redone.
- `src/lib/design/tokens-contrast.test.ts`: contrast (section 1).
- `pnpm typecheck`, `pnpm lint`.
