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
  fills while you study. One WebGL context for all of it (the two skies have their own and give it
  back when they leave the page); a lost one is asked for again. No work while nothing moves, drawn at
  30 fps only while a block runs. Put `<GlassFill />` first inside an element with class `glass` and a radius.
  - Only over the backdrop. Never stack a pane on a pane, never glass behind long text or tables:
    lists sit on the page.
  - Without WebGL, with reduced transparency or in forced colours, `.glass` in `shell.css` is the fallback. With
    reduced motion the liquid is still.
  - Text over the scene is measured in `scene.test.ts` (axe cannot see a canvas), and so is a pane
    against the night sky: `--glass-body` is what lifts it, not a second border.
- **State is a mark, not a chip.** `academic-status-vocabulary.tsx` owns one 16px drawing per
  status; the colour lives in the mark and the control around it is neutral. Done is grey and
  struck; being taken is a lit disc and a firmer name, never an underline. A status is a folded
  pill that opens; Campus asks once a term whether the cursada ended and never changes it alone.
- **Corners share a centre.** A row inside a card takes the card's radius minus the gap.
- **One line first.** Adding a date, a commitment or a plan starts as a sentence; what it says
  fills controls the student can touch, and a touched control is never overwritten.
- **⌘K goes anywhere.** `search-palette.tsx`: what is next, what is being taken and every section
  with nothing typed; typed, results, and the words themselves as a new date or a question.
  A word with a slip in it finds nothing, so the nearest names are offered (`near.ts`).
  ⌘1–⌘9 are the sections, only in Campus's own window.
- **The sections are grouped by what one goes there for** (`NAV_GROUPS`): the day (Hoy, Calendario,
  with no name over it), Facultad (Materias, Finales, Carrera) and Estudio (Aprender, Notas,
  Material). The rail, the Mac's bar, its "Ir" menu, "Más" on a phone and ⌘1–⌘9 follow that order.
  A new section goes into a group; it does not get one of its own.
- **One thing over the page at a time.** Every dialog drawn by hand takes `useLayer`
  (`ui/layers.ts`): the page under it does not scroll, Tab stays inside, the focus lands at once and
  goes back where it was, and Escape closes the one on top and only that one, after an open menu.
  ⌘K and the agent give way to each other; no shortcut opens anything over another dialog. A line to
  type in with a list below is `ui/palette.tsx`: ⌘K, and in Notas the switcher and the search.
- **The sky is Rosario's.** `Backdrop weather` puts clouds, mist and (on Hoy) rain in front of the
  cloth, from Open-Meteo, in the cloth's own tones. It is drawn 3 to 6 times a second
  (rain, 20) and stops in a hidden or unfocused window and with reduced motion. No lightning, no icons, no forecast. Off in Apariencia.
- **The voice is small.** `voice-wave.tsx`: one ink, inside the microphone's own button.
- **Carrera is a tree.** `features/plan`: a tier per year, a node per subject, and only the chosen
  subject's lines lit. Its card floats beside it.
  _Simular_ plays on the same tree (tap: regularizada, aprobada, back) and never writes.
  `tree-layout.ts` depends on the plan alone, so a status never moves a node.
- **Ajustes** is five sections (Estudio, Carrera, Apariencia, Agentes, Cuenta) of `SettingsGroup` and
  `SettingsRow`: a name and a control. The week is Monday to Friday; a weekend row exists only
  when something falls on it.
  A section already seen stays mounted, so moving between them loads nothing. In a narrow window
  the sections lie across the top; on a phone they are the page.
- **Estudio is one sky and one week.** `day-sky.tsx`: a single sky in the light of the hours picked
  (`DAYLIGHT` in `glass/shaders.ts`), never a whole day squeezed into a band. The sun and the moon
  are always both in it and take the hours to them; the pane on the horizon is dragged or pulled by
  an end and bends that same sky. It thins out into the page. Under it, `week-lanes.tsx`: equal days
  in a row are one block, commitments are neutral, and only the time really left to study has
  colour, the colour of that sky (`--ray`), with its total beside each day. There is no "advanced".
- **Aprender teaches one step at a time.** `features/learn`: a short text, one question, an answer
  by letter, key or sentence, and what to go over at the end. The lesson runs outside React
  (`lesson.ts`), so changing screens does not stop it. Formulas are MathML (`components/math.tsx`);
  a button with one takes its name from `domain/say-math.ts`, because browsers leave MathML out.
- **A model answers with pieces, not only words.** `features/pieces`: it writes a fenced block
  (`piezas`, in OpenUI Lang) and Campus draws its own components as the lines arrive: functions
  with letters to move, tables, steps, comparisons, bars, lines, timelines, maps, cards, a quiz.
  Never markup or code from a model: `domain/formula.ts` reads a function without running it.
  A piece is part of the sheet, with no card around it. A saved note gets each one as Markdown
  (`to-markdown.ts`). `guide.ts` is what models are told; a lesson leaves out what asks questions.
- **Charts have three series, in order:** `--series-1`, `-2`, `-3`, tested for colour blindness
  against each theme's surface. One axis, 2px lines, values in ink beside a mark of their colour,
  a fixed place for what the pointer is on, arrow keys, and the same numbers as a table.
- **An investigation shows its four steps as one line** that becomes the rule under "20 fuentes
  leídas, 4 en el informe". The plan is on the sheet until the report takes its place.
- **Agentes is a row of discs.** Every program and company, one always open below; its pane keeps
  its height. Models and prices come from models.dev, with a copy in `lib/ai/catalogue.json`
  (`node scripts/ai-models.mjs`). A key is tried before it is kept.
- **The calendar is a month and a week.** `features/calendar`, own grid. No day view: the chosen
  day is a list beside the month. An event peeks on hover and opens a card anchored to its chip.
- **Rare things live in "Más".** The rail ends in a small dock: search, agent, add; Ajustes is in
  the menu and in ⌘K.
- **Folders look like folders.** `note-shelf.tsx`: frosted front, the real notes over the edge.
- **Layout.** Glass rail of 240px (⌘B hides it), content in one 46rem column on Hoy, 52rem on Finales, full
  width where there is a table or a calendar.
- **Text links in a row** take the `tap` utility: 44px to a thumb, same row height.
- **Stillness is `transition: none`**, never a very short duration: WebKit left the rail empty and
  deaf to clicks. Check every screen with reduced motion on.
- **Icons:** `ArtIcon`, 24px, a resting and an active drawing; they never tilt or bounce on hover. No illustrations of people.

- **On a Mac there is no title bar.** The page reaches the top edge and the lights sit in the rail;
  `app/window-chrome.ts` lets the first 52px drag and zoom the window.
- **On macOS 26 and later the rail is the system's.** `desktop/src-tauri/src/mac/rail.rs` draws it
  in AppKit with the system's Liquid Glass, and the page leaves its place empty
  (`components/native-rail.ts`). `nav-model.ts` stays the only list of sections: a test fails when
  the native bar or menu bar and it disagree. Elsewhere the web rail is the same as always.
  The glass is the clear one by night and the regular one by day, where the clear one is flat white.

Coolvetica cannot be shipped (desktop-only licence); Inter Tight stands in for it.

## 0. How the code is organised

In `src/styles/`:

| File                           | Owns                                                                                                                                           |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `globals.css`                  | The one entry point: cascade layers, Tailwind, then the imports **in cascade order**. Nothing else may import a stylesheet.                    |
| `tokens.css`                   | Every value in this document: colour (light, dark, four accents), type, shape, light, motion, sizes.                                           |
| `base.css`                     | Element defaults: focus ring, selection, scrollbars, reduced motion.                                                                           |
| `controls.css`                 | Every control, from the element itself (section 4).                                                                                            |
| `shell.css`, `campus-blue.css` | The rail, the phone's bars and glass; panes, lists, the account menu.                                                                          |
| `palette.css`, `capture.css`   | ⌘K and its two sisters in Notas; the line that adds a date.                                                                                    |
| `workspace.css`, `shelf.css`   | Notas: explorer and tabs; the shelf of sheets and folders.                                                                                     |
| `note.css`                     | A note: its paper, everything written in it (`md-*`), the format bar, the panel beside it.                                                     |
| `motion.css`                   | The change between screens and how things arrive.                                                                                              |
| `contrast.css`                 | What the system asks for: less transparency, its own colours. Imported last.                                                                   |
| One sheet per screen           | `calendar`, `career`, `course`, `finals`, `study`, `sky`, `learn`, `pieces`, `radar`, `agents`, `settings`, `blue-onboarding`, `blue-startup`. |
| `src/components/ui/*`          | Primitives (section 4).                                                                                                                        |

**Why one graph.** Surfaces used to import their stylesheet from the route that needed it.
Equal-specificity rules then won by _load order_, which depended on which screen you had visited
first (Settings rendered with a 24px different rhythm depending on the path to it). A single
ordered import list makes the cascade a fact of the source, and lets `@shadcn/lint` see every
class (`no-unknown-classes` went from 212 findings to 4).

**A component never names a colour, only a role.** The Tailwind utilities (`bg-paper`,
`text-ink-muted`) and the short names of the hand-written sheets (`--c-ink`, `--c-glass`) resolve to
the same tokens, so theme and accent change in one place.

## 1. Colour

Rule: **a role, not a hue.** Components use `bg-paper-elevated`, `text-ink-muted`, `shadow-floating`;
stylesheets use `var(--…)`. The values, with the reason for each, are in `src/styles/tokens.css` and
nowhere else: one palette, its dark twin and four accents. Fills and lines are ink at a low alpha
(`--color-fill`, `--color-fill-strong`, `--color-rule`), so they sit on white, glass or sky alike.

`src/lib/design/tokens-contrast.test.ts` measures every text, focus and field pair in both themes
with all four accents.

### Status is never colour alone

Unknown or unavailable academic data is **text** ("no publicó las correlatividades…"); product
claim, regression-tested. A status is a drawing with its own shape and its word beside it or in its
name: `academic-status-vocabulary.tsx` is the only list of them.

## 2. Typography

Ten sizes, four weights and one more for the wordmark, all in `tokens.css` with what each is for. 14px for rows and body, 13px for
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
- **Between screens only the page changes.** It is the one named part of the view transition; what
  floats (the phone's bars, the add button, a toast) is named too while it runs, or the page would
  be painted over it. No name outlives the transition.
- **Heights** are `--control-sm`, `--control`, `--control-lg`: 44px under a thumb, 30/36/40 under a
  pointer.

## 4. Controls

`src/styles/controls.css` styles the **element**, not a class: every `input`, `textarea`, `select` (and
its open menu), checkbox, radio, switch (`role="switch"`), range, `summary`, `dialog` and `kbd` is ours
the moment it is written. There is nothing to remember and nothing to forget.

- **Buttons** are one pill lit from above: `primary` in ink (`.btn-lit`), `secondary` clear
  (`.btn-quiet`). Pressed, the light goes and the shade comes inside; nothing around them moves.
- **A box with its button inside** (the composer) shares its centre with it: 64px and 48px, 8px apart.
- **The range** is an ink track with a pill for a thumb; held, it swells and clears.
- A field whose component draws the frame (composer, ⌘K, the capture line) says `data-bare`.
- `.seg` is one track with one thumb that slides (anchor positioning); the rail uses the same thumb.
- No `window.confirm` (`ui/confirm.ts`), no `type="date"` (`ui/date-field.tsx`), no browser tooltip
  (`ui/tooltips.tsx` takes over every `title`).
- `.pane` is a plain surface on the page; `.pane-rows` puts hairlines between its rows.
  `.workspace-pane` is a full-height one (Calendario, Notas).
- `.reveal`: what you can do to a row appears when you get to it. On a phone a row keeps its main
  action and one "…" (`ui/more-menu.tsx`, a native popover) for the rest: never a line of icons.
- The board of Materias is the list stood up: each column a `.pane`, each card one of its rows. A
  finger holds a card to pick it up; a swipe scrolls.

### Glass

Two kinds, never one on the other. `glass.tsx` bends a scene Campus draws itself, for the panes of the
app: one bend, one fill and **one edge**, the same on every pane (no inner lip, no second ring; the
system's own side bar has none either). `liquid.ts` bends the live page behind an element, for a bar that floats over it: a displacement
map from the shape's own rim, one bend for every channel, so no coloured edges. Only Chromium can; the
rest, and whoever asked for less transparency, get the plain blur of the stylesheet.

### The public page

Three materials: paper is work, glass is what floats and can be pressed, and the page. Orange is your
part of the work. One object per section, a large title, hardly a word. The film (`Film`) is the real
demo, shot frame by frame by `scripts/film/shoot.mjs`: when the screens in it change, shoot it again.
The window in it is always whole, with orange around it, and its text reads at the size of the page.

## 5. Patterns

- **Screen:** `.blue-screen` (grid, 24px gap) → `PageHeader` (title, one action) → content. Title is the page `<h1>`. Onboarding caps its container at 1300px.
- **Panel:** `.pane` (or `.blue-panel`, padded): the plain glass surface, `radius-2xl`. Its head is an
  `h2` and at most one link; the title is the part allowed to wrap, so keep the link short ("Abrir",
  "Ver plan").
- **Empty state:** one `Illustration` (decorative when the title already says it, else described),
  one short title, no description, **at most one action**. A quiet pane
  (`.empty-pane`) when it replaces a list; without one (`quiet`) inside a section that has its own heading.
  Every list/detail screen handles loading, empty, populated and error explicitly.
- **Error:** `ErrorState`, the same pane as the empty one: what failed, why, "Reintentar". One
  line, or the whole pane with an `illustration` when nothing else loaded; `quiet` has no pane of its
  own, for inside a panel.
- **Dialog:** title (`h2`, `labelledBy`), fields in a column with 16px gap, `ModalFooter` with Cancel
  (secondary) then the primary. Errors inline under the field and summarised in a live region.
- **Form:** vertical labels above fields, required marked in the label text.
- **Status:** the mark of section 1, never without its word.
- **Navigation:** the glass rail on ≥ 768px, bottom bar below; the active item is `aria-current`.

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
- **Colours** (`--brand-*` in `tokens.css`, never a surface role): in the app, ink arc `#0e0f11` and
  orange dot `#ff5a1f`; on dark, `#f3f3f5` and the same dot. The files in `public/brand` and the icons
  are still the navy `#10224a` and blue `#155dd6` (on navy: white and `#5b9bff`) they were drawn in,
  and so is the PWA `theme_color`.
- **Wordmark:** "Campus" in the brand face (`--font-brand`), the mark 1.6 times its size; gap 0.4em. Text, not outlines, so it stays accessible.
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
`prefers-reduced-motion`, `prefers-reduced-transparency` and `forced-colors` honoured (in
forced colours edges are outlines and what is chosen wears `Highlight`) · colour never the only signal · contrast per section 1 (tested).

## 8. Enforcement

- `src/lib/design/foundation.test.ts` fails, naming the line, on a size, weight, corner, duration,
  curve or hex written outside `tokens.css`, on a variable that does not exist, and on a control left
  for the browser to draw. The public page (`src/features/landing`) is inside it.
- `src/lib/design/tokens-contrast.test.ts`: contrast (section 1).
- `pnpm typecheck`, `pnpm lint`.

### Notas

- The Markdown file is the only document. Its marks are never shown, not even at the cursor, so
  nothing moves while one writes: the bar, the shortcuts, `/`, `[[` and small cards change them. "Ver
  el Markdown" shows the file as it is.
- `components/workspace/editor`: one CodeMirror extension per file. What takes whole lines (tables,
  files, formulas) is a block (`blocks.ts`); what goes among words, a decoration (`live.ts`).
- The page scrolls, not the editor. Whatever opens or scrolls asks how much the bar covers
  (`underBar`), and the room at the end (`--note-end`) belongs to the editor.
- A file is attached in `Adjuntos`, beside the note, and written as `![[name]]`, or `![[name|320]]`
  and `![[name#page=2]]`. The file is kept first, the line written after.
- How the sheet looks (letter, size, width, paper) is of the device, never of the note.
- A note keeps its editor while its file gets another name (`hold`/`release` in `autosave.ts`).

### Audio (Aprender)

`talk-view.tsx`. Las palabras se leen como la letra de una canción: lo que suena va en tinta plena y
el resto en `--c-ink-2`. La barra de abajo es la misma pieza de vidrio de principio a fin: primero
dice en qué paso va y después reproduce, así que nada se mueve cuando termina. El botón de escuchar
es solo el ícono, que ya es un disco.
