import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { AIR, CLOUDS, LAMPS, partAt, TONES } from './scene'

const css = readFileSync('src/styles/tokens.css', 'utf8')

/** The palette declares it twice: light first, then night. */
function mutedInk(theme: 0 | 1): number[] {
  const hex = [...css.matchAll(/--color-ink-muted: #([0-9a-f]{6})/g)][theme]![1]!
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
}
const luminance = (rgb: readonly number[]) => {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const ratio = (a: readonly number[], b: readonly number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

/** axe cannot read a canvas, so the cloth behind the text is measured here. */
describe('text over the scene', () => {
  // The grain and the lamp's tint, added on top of the tone.
  const spare = 0.005 + Math.max(...Object.values(LAMPS).flatMap((l) => l.tint.map(Math.abs)))
  it.each([
    ['light', TONES.light[0] - spare, mutedInk(0)],
    ['dark', TONES.dark[1] + spare, mutedInk(1)],
  ] as const)('keeps muted text at 4.5:1 on the hardest %s fold', (_, tone, ink) => {
    expect(
      ratio(
        ink,
        [tone, tone, tone].map((v) => v * 255),
      ),
    ).toBeGreaterThanOrEqual(4.5)
  })
  it.each([
    ['light', CLOUDS.light[0], mutedInk(0)],
    ['dark', CLOUDS.dark[1], mutedInk(1)],
  ] as const)('keeps it on the hardest %s cloud', (_, tone, ink) => {
    const spare = 0.6 * Math.max(...Object.values(LAMPS).flatMap((l) => l.tint.map(Math.abs)))
    const worst = (tone > 0.5 ? tone - spare : tone + spare) * 255
    expect(ratio(ink, [worst, worst, worst])).toBeGreaterThanOrEqual(4.5)
  })
  it.each([
    ['light', AIR.light, mutedInk(0)],
    ['dark', AIR.dark, mutedInk(1)],
  ] as const)('keeps it on a clear %s sky', (_, air, ink) => {
    expect(
      ratio(
        ink,
        air.map((v) => v * 255),
      ),
    ).toBeGreaterThanOrEqual(4.5)
  })
})

/** The plain panes of the night: --glass-body over whatever part of the sky is behind. */
describe('a pane at night', () => {
  const night = css.slice(css.indexOf(":root[data-theme='dark'] {"))
  const [, hex] = /--glass-body: #([0-9a-f]{6})/.exec(night)!
  const [, share] = /--c-glass: color-mix\(in srgb, var\(--glass-body\) (\d+)%/.exec(night)!
  const body = [0, 2, 4].map((i) => parseInt(hex!.slice(i, i + 2), 16))
  const over = (sky: readonly number[]) =>
    body.map((v, i) => (v * +share!) / 100 + sky[i]! * 255 * (1 - +share! / 100))

  it('stands out from a clear sky', () => {
    expect(
      ratio(
        over(AIR.dark),
        AIR.dark.map((v) => v * 255),
      ),
    ).toBeGreaterThanOrEqual(1.15)
  })
  it.each([
    ['a clear sky', AIR.dark],
    ['the brightest cloud', [CLOUDS.dark[1], CLOUDS.dark[1], CLOUDS.dark[1]]],
  ] as const)('keeps muted text at 4.5:1 over %s', (_, sky) => {
    expect(ratio(mutedInk(1), over(sky))).toBeGreaterThanOrEqual(4.5)
  })
})

it.each([
  [9, 'day'],
  [19, 'dusk'],
  [23, 'night'],
  [3, 'night'],
] as const)('at %i h the light is %s', (hour, part) => {
  expect(partAt(new Date(2026, 11, 24, hour))).toBe(part)
})
