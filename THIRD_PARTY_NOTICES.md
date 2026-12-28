# Third-party notices

**Last reviewed:** 2026-08-14
**Scope:** the `campus-poc` repository.

## What this file is for

This file exists to keep Campus honest about other people's work. It has two jobs:

1. **Attribution for what we ship.** Some licences (BSD, Apache-2.0, MIT, OFL) require that
   their copyright notice and licence text travel with any redistribution. Campus is a web
   application, so the moment we ship a bundle, we are redistributing those dependencies.
   Section 1 records them.
2. **A provenance ledger for reused code.** If Campus ever copies or ports source code from
   another project — as opposed to installing it from a package registry — the copied file,
   its origin, its licence, and the retained copyright header get recorded in section 2. That
   record is what makes the reuse defensible instead of accidental.

The rules that decide whether reuse is allowed at all live in
[`docs/research/open-source-reuse.md`](docs/research/open-source-reuse.md). Short version:
permissive (MIT/BSD/ISC/Apache-2.0) may be reused with provenance and notice; GPL/AGPL,
proprietary, and unverified licences are reference-only.

## 1. Dependencies Campus ships

These are installed from npm and bundled into the client build. Versions are the ones resolved
in `pnpm-lock.yaml` at the date above; licence values were read from each package's own
`package.json` and `LICENSE` file inside `node_modules`, not from a registry summary page.

| Package                    | Version  | Licence        | Copyright holder                                                    |
| -------------------------- | -------- | -------------- | ------------------------------------------------------------------- |
| `react`                    | 19.2.8   | MIT            | Meta Platforms, Inc. and affiliates                                 |
| `react-dom`                | 19.2.8   | MIT            | Meta Platforms, Inc. and affiliates                                 |
| `@tanstack/react-router`   | 1.170.27 | MIT            | Tanner Linsley                                                      |
| `@tanstack/react-query`    | 5.101.4  | MIT            | Tanner Linsley                                                      |
| `@supabase/supabase-js`    | 2.112.3  | MIT            | Supabase                                                            |
| `clsx`                     | 2.1.1    | MIT            | Luke Edwards                                                        |
| `tailwind-merge`           | 3.6.0    | MIT            | Dany Castillo                                                       |
| `date-fns`                 | 4.4.0    | MIT            | Sasha Koss and contributors                                         |
| `class-variance-authority` | 0.7.1    | **Apache-2.0** | Joe Bell                                                            |
| `lucide-react`             | 0.544.0  | ISC            | Lucide Contributors (icon set forked from Feather, Cole Bemis, MIT) |
| `temml`                    | 0.14.1   | MIT            | Ron Kok                                                             |
| `@openuidev/react-lang`    | 1.4.2    | MIT            | Thesys Inc.                                                         |
| `@openuidev/lang-core`     | 1.4.2    | MIT            | Thesys Inc.                                                         |
| `zod`                      | 4.6.7    | MIT            | Colin McDonnell                                                     |
| `tailwindcss` (build-time) | 4.1.x    | MIT            | Tailwind Labs, Inc.                                                 |

**Apache-2.0 note.** `class-variance-authority` is the only Apache-2.0 runtime dependency.
Apache-2.0 §4 requires that we retain its copyright, licence, and any `NOTICE` file contents
in redistributions. The package ships no `NOTICE` file, so retaining the licence text and this
table entry satisfies the obligation. Apache-2.0 also carries an explicit patent grant, which
is a benefit, not a burden — but it does mean CVA cannot be silently vendored without this
notice.

**OpenUI note.** `@openuidev/lang-core` can report its use to its makers at install time. Its
install script is not allowed to run (`pnpm-workspace.yaml`), and `noTelemetry()` in
`vite.config.ts` takes the address and the key out of the bundle; the build fails if they are left.

**Lucide note.** Lucide is ISC-licensed and derives from Feather Icons (MIT, Cole Bemis). Both
notices are reproduced inside `node_modules/lucide-react/LICENSE`; the attribution above is the
shipped acknowledgement.

**Fonts.** Campus bundles **Inter Tight** (`public/fonts/inter-tight`, variable, latin subset)
and **Prompt** (`public/fonts/prompt`), both under the SIL Open Font License 1.1; each `OFL.txt`
travels beside its files. Coolvetica (Typodermic) is **not** bundled: its free licence covers
desktop use, not embedding in an app or a site.

## 2. Copied or ported source code

**These files derive from other projects** (added 2026-12-24). The table below records them and
the full licence texts follow.
Every other third-party artefact in Campus arrives through `package.json` or `Cargo.toml`.

The one place worth being precise about is the UI layer. `src/components/ui/` and
`src/lib/utils.ts` follow **shadcn/ui** conventions — the `cva` + `cn(clsx, twMerge)` idiom, the
variant-map component shape. shadcn/ui is MIT (Copyright shadcn), and its whole distribution
model is "copy this into your project", so copying would be permitted. We did not: the
components were written against Campus's own design tokens (`docs/design.md`), and no
`components.json` or shadcn CLI registry is configured. The `cn` helper is a four-line,
widely-reproduced idiom rather than a substantial portion of the work. We record the influence
here anyway, because provenance that is written down before it is needed is worth more than
provenance reconstructed afterwards.

### How to add an entry here

When code is genuinely copied or ported, add a row and do all three of these:

1. Keep the original copyright header **in the file itself**. Do not strip it.
2. Add a comment at the top of the copied file stating the upstream URL, the commit or tag it
   came from, and the licence.
3. Record it below.

| Campus file                                          | Upstream project                                                                                                                         | Upstream file                                 | Commit / tag                               | Licence | Notes                                                                                                                                                                                          |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------ | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `desktop/native/dictation/SpeechEngine.swift`        | [T3 Code](https://github.com/pingdotgg/t3code), itself adapted from [`@react-native-ai/apple`](https://github.com/callstackincubator/ai) | `native/apple-speech/AppleSpeechEngine.swift` | `6994b011d2b8fb8ef7d2004925aa4c2d231269c1` | MIT     | Locale check, model installation and analyzer set-up. Changed: live microphone buffers, partial results, no alternatives.                                                                      |
| `src/features/study/composer.tsx`                    | [T3 Code](https://github.com/pingdotgg/t3code)                                                                                           | chat composer (`apps/web/src`)                | `6994b011d2b8fb8ef7d2004925aa4c2d231269c1` | MIT     | Shape and behaviour of the box: text on top, controls below, send that turns into stop. Rewritten on Campus's state.                                                                           |
| `src/styles/shell.css`, `src/styles/tokens.css`      | [T3 Code](https://github.com/pingdotgg/t3code)                                                                                           | surface and button styles (`apps/web/src`)    | `6994b011d2b8fb8ef7d2004925aa4c2d231269c1` | MIT     | CSS fallback of the glass and the lit top edge of solid buttons.                                                                                                                               |
| `src/components/glass/shaders.ts`                    | [LiquidGlass](https://github.com/ybouane/liquidglass) by ybouane                                                                         | fragment shader (`src`)                       | `59af227103795f06421a96e2c7d3dceb081decd2` | MIT     | The model: rounded-rect distance field, bevel refraction, per-channel bend, rim light. Changed: refracts Campus's own scene instead of a capture of the page; the ball and its liquid are new. |
| `src/components/glass/shaders.ts` (edge of the pane) | [Glass Icon Reveal](https://github.com/zanwei/glass-icon-reveal) by zanwei, through the 21st.dev component the student provided          | fragment shader                               | as provided on 2026-12-24                  | MIT     | Snell refraction over a quarter-round rim. Rewritten for WebGL 1 and for Campus's own scene; none of the logo, field or timeline code is used.                                                 |

The rest of `desktop/native/dictation/` (recorder, Groq request, Keychain, command line) was
written for Campus. No name, logo or artwork of either project is used; `claude.svg` (below) is
Anthropic's mark, taken from T3 Code's copy.

#### T3 Code

```text
MIT License

Copyright (c) 2026 T3 Tools Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

#### LiquidGlass

Its `package.json` and README declare the MIT licence; the repository ships no separate licence
file at that commit. Copyright its author, ybouane. The MIT terms are the ones reproduced above
for T3 Code.

#### Glass Icon Reveal

The component states that its shader is ported from zanwei/glass-icon-reveal under the MIT licence.
The MIT terms are the ones reproduced above for T3 Code; copyright its author, zanwei.

#### Ideas, not code

Siri Wave, Glassmorphism Folder Cards and Cloud Shader (Aceternity), all on 21st.dev, gave the idea
for the voice wave, the note folders and the clouds. Their source was not read or copied.

#### Feynman

The way `src/features/learn/researcher.ts` and `research.ts` investigate (a plan, evidence before
writing, a check of every citation, sources only with an address that was opened) follows the
prompts of [Feynman](https://github.com/companion-inc/feynman), copyright (c) 2026 Companion, Inc.,
MIT. Rewritten in Spanish and cut down; no code was copied. The MIT terms are the ones reproduced
above for T3 Code.

#### Open Notebook

The way `src/features/learn/answerer.ts` answers over the student's material (look up, ask for
more searches, answer with numbered sources) follows
[Open Notebook](https://github.com/lfnovo/open-notebook), copyright (c) 2024 Luis Novo, MIT. No code
was copied. The MIT terms are the ones reproduced above for T3 Code. `scriptwriter.ts` follows its
podcasts the same way: an outline first, then who says what.

#### llama.cpp and Chatterbox

Not in the app: "Ana y Leo" are downloaded when the student asks for them.
[llama.cpp](https://github.com/ggml-org/llama.cpp), copyright (c) 2023-2026 The ggml authors, MIT,
and [Chatterbox Multilingual](https://huggingface.co/ResembleAI/chatterbox), copyright (c) 2025
Resemble AI, MIT, as converted in
[ggml-org/chatterbox-GGUF](https://huggingface.co/ggml-org/chatterbox-GGUF).

#### Argentinian Spanish recordings

`desktop/native/voice/people/*.wav` come from
[OpenSLR 61](https://www.openslr.org/61/), © 2018, 2019 Google, Inc., CC BY-SA 4.0, and keep that
licence. What was changed is in the `LICENSE.md` beside them.

#### Crossref, Europe PMC and Wikipedia

"Investigar" asks their open APIs from the student's computer. Abstracts and extracts are shown as
quotes with a link to where they come from; Wikipedia's text is CC BY-SA 4.0.

#### Models, prices and company marks

`src/lib/ai/catalogue.json` and the list Campus asks for while a model is being chosen come from
[models.dev](https://models.dev) (MIT, copyright its contributors), trimmed by
`src/lib/ai/catalogue.ts`. `src/assets/providers/*.svg` are its logos, except `claude.svg`, from
T3 Code. The MIT terms are the ones reproduced above for T3 Code. The marks belong to their
companies and only say which one an option is.

#### Moon and Sun

The sun that sets into a moon in `src/styles/settings.css` (`.sky-*`) follows
[Moon and Sun](https://codepen.io/RefractedColor/pen/mdWZRPQ), copyright (c) 2026 Refracted Color,
MIT. The MIT terms are the ones reproduced above for T3 Code.

#### Weather data

[Weather data by Open-Meteo.com](https://open-meteo.com/), CC BY 4.0. Current conditions for the
centre of Rosario, turned into cloud cover, wind and rain for the backdrop. The free API is for
non-commercial use only: a Campus with subscriptions or adverts needs their paid plan.

#### @react-native-ai/apple

```text
MIT License

Copyright (c) 2024-2025 Szymon Rybczak
Copyright (c) 2025-present Callstack

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Known trap for future reuse

If Campus ever ports SilverBullet's Live Preview CodeMirror extensions, note that
`client/codemirror/hide_mark.ts`, `client/codemirror/list.ts` and `client/codemirror/util.ts`
are **not** covered by SilverBullet's MIT licence alone. They are forks of
[ixora](https://codeberg.org/retronav/ixora) by Pranav Karawale and carry an **Apache-2.0**
header. Porting them means honouring Apache-2.0 attribution — retaining the header and adding
a row above — not just MIT attribution to Zef Hemel. This is exactly the kind of detail that
gets lost when code is copied without reading the file headers.

## 3. Reference-only projects

Campus's research reads several projects for architecture and UX ideas without reusing their
code. Ideas, interface shapes, and design decisions are not copyrightable; source code is.
Projects under GPL/AGPL or proprietary licences are studied and cited in
`docs/research/open-source-reuse.md`, and **no code from them appears in Campus**. They are
listed there rather than here, because reading a project creates a citation obligation, not a
licence obligation.
