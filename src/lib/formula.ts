import type temml from 'temml'

type Temml = typeof temml
let loaded: Temml | null = null
let loading: Promise<void> | null = null

/** The formulas' engine weighs as much as a screen: it comes with the first formula. */
export const loadFormulas = () =>
  (loading ??= import('temml').then(
    (module) => {
      loaded = module.default
    },
    // Without it formulas stay as they were written; the next one tries again.
    () => {
      loading = null
    },
  ))

export const formulasLoaded = () => loaded !== null

/** How they are written here. A new object each time: Temml keeps in it what it defines. */
const spanish = () =>
  Object.fromEntries(
    ['sen', 'tg', 'cotg', 'arcsen', 'arctg', 'senh', 'tgh', 'mcd', 'mcm'].map((name) => [
      `\\${name}`,
      `\\operatorname{${name}}`,
    ]),
  )

/** One that may not fit in a line: it goes on in the next one, at an equals or a plus. */
export const isLong = (tex: string) => tex.length > 30

/** Safari never breaks a formula, only between two of them: each stretch is one. */
function inPieces(html: string): string {
  let depth = 0
  let first = true
  return html.replace(/<(\/?)(\w+)[^>]*>/g, (tag, end: string, name: string) => {
    if (end) {
      depth--
      return tag
    }
    const next = depth++ === 1 && name === 'mrow'
    if (!next) return tag
    const cut = first ? tag : `</math><math>${tag}`
    first = false
    return cut
  })
}

/** In the ink of the page, day and night: a black asked for by a model is lost on black. */
const inked = (html: string) =>
  html.replace(/<[^>]*>/g, (tag) =>
    tag
      .replace(/(?:background-)?color:[^;"]*;?/g, '')
      .replace(/mathbackground="[^"]*"/g, 'mathbackground="currentcolor"'),
  )

/** In `em` and points: nothing in a formula may cover the page. */
const LARGEST: [number, number] = [10, 100]

/**
 * MathML of a formula, or null for one that is not TeX or came before the engine. Temml
 * escapes what it is given and is asked to trust nothing (no links, no styles).
 */
export function drawFormula(tex: string, block: boolean): string | null {
  if (!loaded) return null
  try {
    const goesOn = !block && isLong(tex)
    const html = loaded.renderToString(tex, {
      displayMode: block,
      throwOnError: true,
      trust: false,
      wrap: goesOn ? 'tex' : 'none',
      maxSize: LARGEST,
      macros: spanish(),
    })
    return inked(goesOn ? inPieces(html) : html)
  } catch {
    return null
  }
}
