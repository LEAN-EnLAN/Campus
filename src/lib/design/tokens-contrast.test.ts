import { readdirSync, readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { contrastRatio } from './contrast'
import { eventPaint } from '@/features/calendar/event-paint'
import { ACCENTS } from '@/lib/theme/theme'

/**
 * Contrast, measured from the tokens the stylesheet actually ships, for every
 * theme and every accent a student can pick.
 *
 * The thresholds are WCAG 2.2: 4.5:1 for text (1.4.3), 3:1 for the visual
 * information a control needs to be found and operated (1.4.11: focus ring,
 * input borders).
 */

// Vitest runs from the repository root.
const css = readFileSync('src/styles/tokens.css', 'utf8')

function tokensIn(selector: string): Map<string, string> {
  const start = css.indexOf(`\n${selector} {`)
  if (start < 0) throw new Error(`tokens.css has no ${selector}`)
  const body = css.slice(start, css.indexOf('\n}', start))
  return new Map(
    [...body.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6}|var\(--color-[a-z-]+\));/g)].map(
      (m) => [m[1]!, m[2]!],
    ),
  )
}

const PALETTES = (['light', 'dark'] as const).flatMap((theme) =>
  ACCENTS.map(({ id }) => {
    const dark = ":root[data-theme='dark']"
    return {
      name: `${theme}, ${id}`,
      theme,
      tokens: new Map([
        ...tokensIn('@theme'),
        ...(theme === 'dark' ? tokensIn(dark) : []),
        ...tokensIn(`${theme === 'dark' ? dark : ':root'}[data-accent='${id}']`),
      ]),
    }
  }),
)

function hexOf(tokens: Map<string, string>, name: string): string {
  const value = tokens.get(name)
  if (!value) throw new Error(`no --color-${name}`)
  const alias = /^var\(--color-([a-z-]+)\)$/.exec(value)
  return alias ? hexOf(tokens, alias[1]!) : value
}
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function ratio(tokens: Map<string, string>, fg: string, bg: string): number {
  const [lo, hi] = [luminance(hexOf(tokens, fg)), luminance(hexOf(tokens, bg))].sort(
    (a, b) => a - b,
  ) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

const SURFACES = ['paper', 'paper-elevated', 'paper-sunken']

describe.each(PALETTES)('$name', ({ tokens }) => {
  it.each([...SURFACES, 'accent-soft'])('the focus ring shows on %s (3:1)', (surface) => {
    expect(ratio(tokens, 'focus', surface)).toBeGreaterThanOrEqual(3)
  })

  it.each(['paper', 'paper-elevated'])('field borders stand out from %s (3:1)', (surface) => {
    expect(ratio(tokens, 'field', surface)).toBeGreaterThanOrEqual(3)
  })

  it.each([
    ...['ink', 'ink-muted'].flatMap((ink) => SURFACES.map((s) => [ink, s] as const)),
    ...['accent-ink', 'success-ink', 'danger', 'warning'].flatMap((ink) =>
      ['paper', 'paper-elevated'].map((s) => [ink, s] as const),
    ),
    ['ink', 'accent-soft'],
    ['accent-ink', 'accent-soft'],
    ['success-ink', 'success-soft'],
    ['danger', 'danger-soft'],
    ['warning', 'warning-soft'],
    // Filled buttons, at rest and under the pointer.
    ['paper', 'ink'],
    ['on-danger', 'danger'],
    ['on-tint', 'accent'],
    ['on-tint', 'accent-hover'],
  ] as const)('%s reads on %s (4.5:1)', (fg, bg) => {
    expect(ratio(tokens, fg, bg)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('calendar chips (text, 4.5:1)', () => {
  const kinds = ['midterm', 'assignment', 'class'] as const
  // Hues spread around the wheel: subject colours come from the golden-angle walk.
  const hues = [0, 32, 68, 92, 130, 160, 202, 240, 265, 310, 345]

  for (const theme of ['light', 'dark'] as const) {
    it.each(kinds)(`${theme}: ink on the fill of a %s, at every hue`, (kind) => {
      for (const hue of hues) {
        const paint = eventPaint(hue, kind, theme, false)
        const worst = contrastRatio(
          { l: paint.inkL, c: paint.inkC, h: hue },
          { l: paint.l, c: paint.c, h: hue },
        )
        expect(worst, `${theme} ${kind} hue ${hue}`).toBeGreaterThanOrEqual(4.5)
      }
    })
  }
})

describe('text colours chosen in code (4.5:1)', () => {
  const editorTheme = readFileSync('src/components/workspace/editor/theme.ts', 'utf8')

  /** The token a highlight rule paints with, e.g. `{ tag: tags.link, color: 'var(--color-x)' }`. */
  function highlightColor(tag: string): string {
    const rule = new RegExp(`tag: tags\\.${tag},\\s*color: 'var\\(--color-([a-z-]+)`).exec(
      editorTheme,
    )
    if (!rule) throw new Error(`editor theme has no colour for tags.${tag}`)
    return rule[1]!
  }

  describe.each(PALETTES)('$name', ({ tokens }) => {
    it.each(['link', 'string', 'keyword'])('tags.%s reads on the paper', (tag) => {
      expect(ratio(tokens, highlightColor(tag), 'paper-elevated')).toBeGreaterThanOrEqual(4.5)
    })
  })

  it('names the ink variants for links and strings, not the fill tokens', () => {
    expect(highlightColor('link')).toBe('accent-ink')
    expect(highlightColor('string')).toBe('success-ink')
  })

  it('never paints text with the --color-success fill (it is a fill, ~3:1 as text)', () => {
    const offenders: string[] = []
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = `${dir}/${entry.name}`
        if (entry.isDirectory()) walk(path)
        else if (/\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name)) {
          if (/(?<![\w-])text-success(?![\w-])/.test(readFileSync(path, 'utf8')))
            offenders.push(path)
        }
      }
    }
    walk('src')
    expect(offenders).toEqual([])
  })
})
