import { describe, expect, it } from 'vitest'

import { heights, parseFormula, roundStep, sample, ticks } from './formula'

const at = (text: string, values: Record<string, number> = { x: 2 }) =>
  parseFormula(text, Object.keys(values))?.(values)

describe('a formula as it is written by hand', () => {
  it.each([
    ['2x^2 + 1', 9],
    ['f(x) = 2x² − 1', 7],
    ['-x^2', -4],
    ['2^3^2', 512],
    ['2(x+1)(x-1)', 6],
    ['1/2x', 1],
    ['|x-5|', 3],
    ['2|x-5|+|x|', 8],
    ['√(x+2)', 2],
    ['sen(0) + cos 0', 1],
    ['3,5·x', 7],
    ['e^0', 1],
    ['ln(e^x)', 2],
    ['log(100)', 2],
    ['log2(8x)', 4],
    ['log_10(100)', 2],
    ['sen 2x', Math.sin(4)],
    ['cos 2πx', 1],
    ['√2x', Math.SQRT2 * 2],
    ['x⁴', 16],
    ['1e-3x', 0.002],
    ['x/1e3', 0.002],
    ['1.5e3x', 3000],
    ['2,5e2 + x', 252],
    ['sec(x)', 1 / Math.cos(2)],
    ["f'(x) = 2x", 4],
    ['f(t) = t^2', 4],
  ])('%s', (text, value) => expect(at(text)).toBeCloseTo(value))

  it('reads powers of functions and letters that move', () => {
    expect(at('sen^2(x) + cos^2(x)', { x: 0.7 })).toBeCloseTo(1)
    expect(at('ax^2 + bx', { x: 3, a: 2, b: 1 })).toBe(21)
    expect(at('A·sen(ω)', { x: 1, A: 3 })).toBeUndefined()
    expect(at('A x', { x: 2, A: 3 })).toBe(6)
    expect(at('A x + a', { x: 2, A: 3, a: 1 })).toBe(7)
    expect(at('c*cos(x) + s', { x: 0, c: 3, s: 1 })).toBe(4)
  })

  it.each(['', 'x +', '(x', 'x)', 'q + 1', 'alert(1)', 'x; y', 'constructor', 'x'.repeat(400)])(
    'refuses %j',
    (text) => expect(parseFormula(text)).toBeNull(),
  )
})

describe('what is drawn', () => {
  const curve = (text: string, from = -5, to = 5) => {
    const f = parseFormula(text)!
    return sample((x) => f({ x }), from, to)
  }
  it('cuts a curve where it jumps or is not there', () => {
    expect(curve('1/x', -1, 1).runs).toHaveLength(2)
    expect(curve('ln(x)', -1, 1).runs).toHaveLength(1)
    expect(curve('x^3').runs).toHaveLength(1)
    // One jump that is small, and none of the places looked at fall on it.
    expect(curve('|x|/x', -3, 4).runs).toHaveLength(2)
    // Seven branches from −10 to 10, and nothing between them.
    expect(curve('tan(x)', -10, 10).runs).toHaveLength(7)
  })

  it('joins what only looks like a jump', () => {
    expect(curve('atan(1000x)', -5, 7).runs).toHaveLength(1)
  })

  it('starts where the function does', () => {
    const [[first]] = curve('√x', -1, 10).runs as [[[number, number]]]
    expect(first[0]).toBeCloseTo(0)
    expect(first[1]).toBeCloseTo(0, 3)
  })

  it('does not take a fast wave for a slow one, nor for nothing', () => {
    const { runs, even } = curve('sen(24*pi*x)', -10, 10)
    const ys = runs.flat().map(([, y]) => y)
    expect(Math.max(...ys)).toBeGreaterThan(0.9)
    expect(heights([{ runs, even }])[1]).toBeGreaterThan(0.6)
  })

  it('does not let what goes to infinity flatten the rest', () => {
    const [low, high] = heights([sample((x) => 1 / x, -5, 5)])
    expect(high).toBeLessThan(20)
    expect(low).toBeGreaterThan(-20)
    expect(heights([])).toEqual([-1, 1])
  })

  it('draws a constant flat, whatever is lost in the sums', () => {
    const [low, high] = heights([curve('sen(x)^2 + cos(x)^2')])
    expect(low).toBeCloseTo(0)
    expect(high).toBeCloseTo(2)
  })

  it('marks an axis with round numbers', () => {
    expect(ticks(-5, 5)).toEqual([-4, -2, 0, 2, 4])
    expect(ticks(0, 0.5)).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5])
    expect(ticks(1, 1)).toEqual([])
    expect(roundStep(6, 100)).toBe(0.1)
  })

  it('never counts for ever', () => {
    expect(ticks(1, 1 + 4e-16)).toEqual([])
    expect(ticks(1e17, 1e17 + 64)).toEqual([])
    expect(ticks(-Infinity, Infinity)).toEqual([])
    expect(ticks(NaN, 1)).toEqual([])
  })
})

it.each([
  ['2*a*x^12 + b', String.raw`2\,a\,x^{12} + b`],
  ['3*4*sen(pi*x)', String.raw`3 \cdot 4\,\operatorname{sen}(\pi\,x)`],
  ['e^(-x) / raiz(x)', String.raw`\frac{e^{-x}}{\sqrt{x}}`],
  // It is read as it is drawn: half of x, and not one over 2x.
  ['1/2x', String.raw`\frac{1}{2}\,x`],
  ['e^-(x+(1))', String.raw`e^{-(x + (1))}`],
  ['x**2 - 0.5', String.raw`x^2 - 0{,}5`],
  ['|x| + sen x', String.raw`\lvert x \rvert + \operatorname{sen} x`],
])('writes %s the way it is written by hand', (text, tex) => {
  expect(parseFormula(text, ['x', 'a', 'b'])?.tex).toBe(tex)
})
