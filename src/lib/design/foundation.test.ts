import { readdirSync, readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

/**
 * The foundation, locked. One palette, one type scale, one set of corners, one set
 * of durations, all in tokens.css; and every control drawn by us (controls.css).
 * A value invented anywhere else fails here, with the line that did it.
 */

// The public landing page is its own design, outside the app.
const OUTSIDE = /features\/landing\//

function files(dir: string, ends: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`
    if (OUTSIDE.test(`${path}/`)) return []
    if (entry.isDirectory()) return files(path, ends)
    return ends.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : []
  })
}
const blank = (comment: string) => comment.replace(/[^\n]/g, ' ')
const read = (path: string) => ({
  path,
  text: readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(?<=^|\s)\/\/.*$/gm, blank),
})

const ALL_SHEETS = files('src', /\.css$/).map(read)
const SHEETS = ALL_SHEETS.filter((f) => !f.path.endsWith('styles/tokens.css'))
const CODE = files('src', /\.tsx?$/).map(read)
const SCREENS = CODE.filter((f) => f.path.endsWith('.tsx'))

function offenders(where: typeof SHEETS, pattern: RegExp, fine?: RegExp): string[] {
  return where.flatMap(({ path, text }) =>
    [...text.matchAll(pattern)]
      .filter((m) => !fine?.test(m[1] ?? m[0]))
      .map((m) => `${path}:${text.slice(0, m.index).split('\n').length} ${m[0].trim()}`),
  )
}

describe('stylesheets take their values from tokens.css', () => {
  it('type sizes', () => {
    expect(
      offenders(
        SHEETS,
        /font-size:\s*([^;]+);/g,
        /^(var\(--|inherit|[\d.]+(em|cqi)$|0$|clamp\()/,
      ),
    ).toEqual([])
  })
  it('weights', () => {
    expect(
      offenders(SHEETS, /font-weight:\s*([^;]+);/g, /^(var\(--|inherit|100 900$)/),
    ).toEqual([])
  })
  it('corners', () => {
    expect(
      offenders(
        SHEETS,
        /border(?:-[a-z]+)*-radius:\s*([^;]+);/g,
        /^(var\(--|inherit$|50%$|0$|(?:(?:0|var\(--[\w-]+\))(?: |$))+$|calc\(var\(--)/,
      ),
    ).toEqual([])
  })
  it('durations and curves', () => {
    expect(
      offenders(
        SHEETS,
        /(?:transition|animation)[a-z-]*:\s*([^;]*?\d(?:ms|s)\b[^;]*);/g,
        /^0\.01ms !important$/,
      ),
    ).toEqual([])
    expect(offenders(SHEETS, /cubic-bezier\(|linear\(\s*\d/g)).toEqual([])
  })
  it('colours', () => {
    expect(offenders(SHEETS, /#[0-9a-fA-F]{3,8}\b(?=[^{}]*;)/g)).toEqual([])
  })

  it('names no variable that does not exist', () => {
    const everything = [...ALL_SHEETS, ...CODE].map((f) => f.text).join('\n')
    const defined = new Set(
      [...everything.matchAll(/(--[\w-]+)['"]?\]?\s*:/g)].map((m) => m[1]),
    )
    for (const m of everything.matchAll(/setProperty\(\s*['"](--[\w-]+)/g)) defined.add(m[1]!)
    const missing = [...ALL_SHEETS, ...CODE].flatMap(({ path, text }) =>
      [...text.matchAll(/var\((--[\w-]+)\)/g)]
        .filter((m) => !defined.has(m[1]))
        .map((m) => `${path} ${m[1]}`),
    )
    expect([...new Set(missing)]).toEqual([])
  })
})

describe('screens', () => {
  it('invent no size, corner or colour in a class', () => {
    expect(
      offenders(
        SCREENS,
        /(?<![\w-])(?:text|rounded|bg|border|shadow)-\[(?!length:|var\(|inherit)[^\]]+\]/g,
      ),
    ).toEqual([])
  })

  it('leave nothing for the browser to draw', () => {
    // Its dialogs, its date and time pickers, its colour well.
    expect(
      offenders(CODE, /window\.(?:confirm|alert|prompt)\(|(?<![\w.])(?:confirm|alert)\(['"`]/g),
    ).toEqual([])
    expect(offenders(SCREENS, /type="(?:date|time|datetime-local|month|week|color)"/g)).toEqual(
      [],
    )
    expect(offenders(SCREENS, /<(?:progress|meter|datalist)\b/g)).toEqual([])
  })

  it('stands still with no transition at all, never with a very short one', () => {
    // 0.01ms on every property left the rail empty and unclickable in WebKit.
    const base = read('src/styles/base.css').text
    expect(base).toMatch(/prefers-reduced-motion: reduce[^}]*transition: none !important/)
    expect(offenders(ALL_SHEETS, /transition-duration:\s*0\.\d+ms/g)).toEqual([])
  })

  it('and controls.css draws every kind of control they use', () => {
    const controls = read('src/styles/controls.css').text
    const tags = ['input', 'textarea', 'select', 'option', 'summary', 'dialog', 'kbd']
    for (const tag of tags)
      expect(controls, tag).toMatch(new RegExp(`(^|[\\s,(])${tag}\\b`, 'm'))
    const types = new Set(
      SCREENS.flatMap((f) => [...f.text.matchAll(/<input\b[^>]*?type="([a-z]+)"/g)]).map(
        (m) => m[1]!,
      ),
    )
    const text = ['text', 'search', 'email', 'password', 'url', 'tel']
    for (const type of types)
      if (!text.includes(type) && type !== 'hidden')
        expect(controls, `input ${type}`).toContain(`[type='${type}']`)
  })
})
