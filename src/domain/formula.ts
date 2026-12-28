/**
 * A function the way it is written in a notebook, `2x^2 + a·sen(x)`, turned into something
 * that gives its value. A parser of its own: what a model writes is never run as code.
 */
export type Values = Readonly<Record<string, number>>
type Value = (values: Values) => number
/** Its value, and what was understood as TeX: what is read is exactly what is drawn. */
export type Formula = Value & { tex: string }

const FUNCTIONS: Record<string, (x: number) => number> = {
  sin: Math.sin,
  sen: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  tg: Math.tan,
  sec: (x) => 1 / Math.cos(x),
  csc: (x) => 1 / Math.sin(x),
  cosec: (x) => 1 / Math.sin(x),
  cot: (x) => 1 / Math.tan(x),
  cotg: (x) => 1 / Math.tan(x),
  asin: Math.asin,
  arcsin: Math.asin,
  arcsen: Math.asin,
  acos: Math.acos,
  arccos: Math.acos,
  atan: Math.atan,
  arctan: Math.atan,
  arctg: Math.atan,
  sinh: Math.sinh,
  senh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  tgh: Math.tanh,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log10,
  sqrt: Math.sqrt,
  raiz: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
}
const CONSTANTS: Record<string, number> = { pi: Math.PI, π: Math.PI, e: Math.E }
const MOST = 300
const NAMES = Object.keys(FUNCTIONS).sort((a, b) => b.length - a.length)
const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹'

type Token =
  | { kind: 'number' | 'log'; value: number; text: string }
  | { kind: 'name' | 'call' | 'sign'; text: string }

function tokenize(text: string, names: ReadonlySet<string>): Token[] | null {
  const tokens: Token[] = []
  let rest = text
  while (rest !== '') {
    const number = /^(\d+([.,]\d+)?|\.\d+)/.exec(rest)
    // `log2(x)` is not the logarithm of 2.
    const log = /^log_?(\d+)(?=\()/i.exec(rest)
    const word = /^\p{L}+/u.exec(rest)?.[0]
    let taken: string
    if (number) {
      taken = number[0]
      tokens.push({ kind: 'number', value: Number(taken.replace(',', '.')), text: taken })
    } else if (log) {
      taken = log[0]
      tokens.push({ kind: 'log', value: Number(log[1]), text: log[1]! })
    } else if (word) {
      // `ax` is a times x, unless somebody called something `ax`.
      const lower = word.toLowerCase()
      const call = names.has(word) ? undefined : NAMES.find((name) => lower.startsWith(name))
      const known = names.has(word) ? word : lower.startsWith('pi') ? 'pi' : [...word][0]!
      taken = call ?? known
      tokens.push(call ? { kind: 'call', text: call } : { kind: 'name', text: known })
    } else if ('+-*/^()|'.includes(rest[0]!)) {
      taken = rest[0]!
      tokens.push({ kind: 'sign', text: taken })
    } else return null
    rest = rest.slice(taken.length)
  }
  return tokens
}

/** What has been read so far. `bare` is what is inside its brackets, if it has them. */
interface Read {
  at: Value
  tex: string
  bare?: string
  /** A number on its own. */
  plain?: boolean
}
const bare = (one: Read) => one.bare ?? one.tex
const times = (a: Read, b: Read): Read => ({
  at: (v) => a.at(v) * b.at(v),
  tex: /^[-+]/.test(b.tex)
    ? `${a.tex} \\cdot (${b.tex})`
    : `${a.tex}${/\d$/.test(a.tex) && /^\d/.test(b.tex) ? ' \\cdot ' : '\\,'}${b.tex}`,
})

/** `null` when it is not one, or names something that is not in `names`. */
export function parseFormula(raw: string, names: readonly string[] = ['x']): Formula | null {
  if (raw.length > MOST) return null
  let text = raw.normalize('NFD').replace(/\p{M}/gu, '')
  // `f(t) = t^2` is a function of its letter, whatever its letter is.
  const head = /^\s*(?:\p{L}'*\s*\(\s*(\p{L})\s*\)|y'*)\s*=/u.exec(text)
  if (head) text = text.slice(head[0].length)
  const letter = head?.[1]
  const alias = letter && !names.includes(letter) ? letter : null
  text = text
    .replace(/(\d+(?:[.,]\d+)?|\.\d+)e([+-]?\d+)/gi, '($1*10^($2))')
    .replace(/\*\*/g, '^')
    .replace(/[·×⋅]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–]/g, '-')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (all) => `^${[...all].map((n) => RAISED.indexOf(n)).join('')}`)
    .replace(/√/g, 'sqrt')
    .replace(/\s+/g, '')
  const given = new Set(alias ? [...names, alias] : names)
  const tokens = tokenize(text, given)
  if (!tokens || tokens.length === 0) return null
  let at = 0
  /** Inside bars, the next one closes. */
  let bars = 0
  const is = (sign: string) => {
    const token = tokens[at]
    return token?.kind === 'sign' && token.text === sign
  }
  const take = (sign: string) => is(sign) && Boolean(++at)
  const fail = (): never => {
    throw new SyntaxError(raw)
  }

  function sum(): Read {
    let left = product()
    for (;;) {
      const a = left
      const plus = take('+')
      if (!plus && !take('-')) return left
      const b = product()
      const tex = `${a.tex} ${plus ? '+' : '-'} ${/^[-+]/.test(b.tex) ? `(${b.tex})` : b.tex}`
      left = {
        at: plus ? (v) => a.at(v) + b.at(v) : (v) => a.at(v) - b.at(v),
        tex,
      }
    }
  }
  function product(): Read {
    let left = unary()
    for (;;) {
      const a = left
      if (take('*')) left = times(a, unary())
      else if (take('/')) {
        const b = unary()
        left = { at: (v) => a.at(v) / b.at(v), tex: `\\frac{${bare(a)}}{${bare(b)}}` }
      } else if (startsFactor()) left = times(a, power())
      else return left
    }
  }
  const startsFactor = () =>
    at < tokens!.length && (tokens![at]!.kind !== 'sign' || is('(') || (is('|') && bars === 0))
  function unary(): Read {
    if (take('-')) {
      const a = unary()
      return { at: (v) => -a.at(v), tex: `-${/^-/.test(a.tex) ? `(${a.tex})` : a.tex}` }
    }
    if (take('+')) return unary()
    return power()
  }
  /** `-x^2` is minus the square, and `2^3^2` is 2 to the ninth. */
  function power(): Read {
    const base = factor()
    if (!take('^')) return base
    const exponent = unary()
    return {
      at: (v) => base.at(v) ** exponent.at(v),
      tex: `${base.tex}^${short(exponent)}`,
    }
  }
  const short = (exponent: Read) => {
    const tex = bare(exponent)
    return /^[\da-z]$/i.test(tex) ? tex : `{${tex}}`
  }
  function inside(close: string): Read {
    const a = sum()
    if (!take(close)) fail()
    return a
  }
  function factor(): Read {
    if (take('(')) {
      // A bar inside round brackets opens again.
      const before = bars
      bars = 0
      const a = inside(')')
      bars = before
      return { at: a.at, tex: `(${a.tex})`, bare: a.tex }
    }
    if (take('|')) {
      bars++
      const a = inside('|')
      bars--
      return { at: (v) => Math.abs(a.at(v)), tex: `\\lvert ${a.tex} \\rvert` }
    }
    const token = tokens![at++]
    if (!token || token.kind === 'sign') return fail()
    if (token.kind === 'number')
      return { at: () => token.value, tex: token.text.replace(/[.,]/, '{,}'), plain: true }
    if (token.kind === 'log') {
      const [a, base] = [factor(), Math.log(token.value)]
      return { at: (v) => Math.log(a.at(v)) / base, tex: `\\log_{${token.text}}${a.tex}` }
    }
    if (token.kind === 'name') return letterOf(token.text)
    return call(token.text)
  }
  function letterOf(name: string): Read {
    const own = given.has(name)
      ? name
      : [...given].find((one) => one.toLowerCase() === name.toLowerCase())
    if (own) {
      const key = own === alias ? 'x' : own
      return { at: (v) => v[key] ?? NaN, tex: own }
    }
    const constant = name.toLowerCase()
    if (!Object.hasOwn(CONSTANTS, constant)) return fail()
    return { at: () => CONSTANTS[constant]!, tex: constant === 'e' ? 'e' : '\\pi' }
  }
  /** `sen^2(x)`, as it is written by hand; and `sen 2x`, without brackets. */
  function call(name: string): Read {
    const f = FUNCTIONS[name]!
    const root = f === Math.sqrt || f === Math.cbrt
    const exponent = take('^') ? factor() : null
    const a = is('(') ? factor() : root ? power() : argument()
    const at = (v: Values) => f(a.at(v))
    let tex: string
    if (root) tex = `\\sqrt${f === Math.cbrt ? '[3]' : ''}{${bare(a)}}`
    else if (f === Math.abs) tex = `\\lvert ${bare(a)} \\rvert`
    else
      return {
        at: exponent ? (v) => at(v) ** exponent.at(v) : at,
        tex:
          `\\operatorname{${name}}` +
          (exponent ? `^${short(exponent)}` : '') +
          (a.bare === undefined ? ` ${a.tex}` : a.tex),
      }
    return exponent
      ? { at: (v) => at(v) ** exponent.at(v), tex: `${tex}^${short(exponent)}` }
      : { at, tex }
  }
  /** What follows a function with no brackets: `2x` whole, up to a sign or another function. */
  function argument(): Read {
    let all = power()
    for (;;) {
      const next = tokens![at]
      const goes = next?.kind === 'name' || next?.kind === 'number' || (is('(') && all.plain)
      if (!goes) return all
      all = times(all, power())
    }
  }

  try {
    const read = sum()
    return at === tokens.length ? Object.assign(read.at, { tex: read.tex }) : null
  } catch (cause) {
    if (cause instanceof SyntaxError) return null
    throw cause
  }
}

export interface Curve {
  /** Each stretch without a jump, in the units of the axes. */
  runs: [number, number][][]
}
export interface Sampled extends Curve {
  /** Its heights at places spread evenly: what decides how much of it to show. */
  even: number[]
}

/** Past this a number is only on its way to infinity. */
const HUGE = 1e100
/** How many times a stretch is halved where a curve bends. */
const DEEP = 4
/** Not the middle: a wave that falls on every point would fall on every middle too. */
const PROBE = 0.382

/**
 * The points of a function between two values: closer together where it bends, and cut where
 * it is not defined or jumps, so that nothing is joined that is not.
 */
export function sample(
  f: (x: number) => number,
  from: number,
  to: number,
  points = 240,
): Sampled {
  const at = (x: number) => {
    const y = f(x)
    return Math.abs(y) < HUGE ? y : NaN
  }
  const places = Array.from({ length: points + 1 }, (_, i) => from + ((to - from) * i) / points)
  const ys = places.map(at)
  const even = [
    ...ys,
    ...places.slice(1).map((x, i) => at(places[i]! + (x - places[i]!) * PROBE)),
  ].filter(Number.isFinite)
  const sorted = [...even].sort((a, b) => a - b)
  const share = (part: number) => sorted[Math.floor((sorted.length - 1) * part)] ?? 0
  /** Less than half a pixel of what is going to be shown. */
  const fine = (share(0.95) - share(0.05)) / 500 || Math.abs(share(0.5)) * 1e-9 || 1e-9

  const runs: [number, number][][] = []
  let run: [number, number][] = []
  const cut = () => {
    if (run.length > 1) runs.push(run)
    run = []
  }
  /** The last place next to `x` where it still has a value, on the way to `gone`. */
  const edge = (x: number, gone: number): [number, number] => {
    let [here, there] = [x, gone]
    for (let i = 0; i < 40; i++) {
      const middle = (here + there) / 2
      if (Number.isFinite(at(middle))) here = middle
      else there = middle
    }
    return [here, at(here)]
  }
  /** Halved around where it changes most, a slope gets small and a jump does not. */
  const jump = (x0: number, y0: number, x1: number, y1: number) => {
    const whole = Math.abs(y1 - y0)
    let [a, ya, b, yb] = [x0, y0, x1, y1]
    for (let i = 0; i < 40; i++) {
      const middle = (a + b) / 2
      const y = at(middle)
      if (!Number.isFinite(y)) break
      if (Math.abs(y - ya) > Math.abs(yb - y)) [b, yb] = [middle, y]
      else [a, ya] = [middle, y]
      if (Math.abs(yb - ya) < whole / 2) return null
    }
    return [
      [a, ya],
      [b, yb],
    ] as [number, number][]
  }
  const join = (x0: number, y0: number, x1: number, y1: number, left: number) => {
    const [here, there] = [Number.isFinite(y0), Number.isFinite(y1)]
    if (!here && !there) return
    if (!here || !there) {
      const [x, y] = here ? edge(x0, x1) : edge(x1, x0)
      // It may fall for ever there, as a logarithm does: halved more times, it is a curve.
      if (here) {
        if (x > x0) join(x0, y0, x, y, DEEP * 3)
        cut()
      } else {
        cut()
        run.push([x, y])
        if (x < x1) join(x, y, x1, y1, DEEP * 3)
      }
      return
    }
    const x = x0 + (x1 - x0) * PROBE
    const y = at(x)
    const straight = Math.abs(y - (y0 + (y1 - y0) * PROBE)) <= fine
    if (!straight && left > 0) {
      join(x0, y0, x, y, left - 1)
      join(x, y, x1, y1, left - 1)
      return
    }
    const ends = !straight && Math.abs(y1 - y0) > fine * 4 ? jump(x0, y0, x1, y1) : null
    if (ends) {
      run.push(ends[0]!)
      cut()
      run.push(ends[1]!)
    }
    run.push([x1, y1])
  }
  if (Number.isFinite(ys[0])) run.push([places[0]!, ys[0]!])
  for (let i = 1; i < places.length; i++)
    join(places[i - 1]!, ys[i - 1]!, places[i]!, ys[i]!, DEEP)
  cut()
  return { runs, even }
}

/** The heights worth showing: without the ends of what shoots off to infinity. */
export function heights(curves: readonly Sampled[]): [number, number] {
  const ys = curves.flatMap((curve) => curve.even).sort((a, b) => a - b)
  if (ys.length === 0) return [-1, 1]
  const low = ys[0]!
  const high = ys.at(-1)!
  const at = (share: number) => ys[Math.floor((ys.length - 1) * share)]!
  const [p5, p95] = [at(0.05), at(0.95)]
  const middle = p95 - p5
  const size = Math.max(Math.abs(low), Math.abs(high))
  // A constant, give or take what a computer loses in the sums: it is a flat line.
  if (high - low <= size * 1e-9) {
    const air = Math.max(1, size * 0.1)
    return [low - air, high + air]
  }
  const bottom = low < p5 - 2 * middle ? p5 - middle / 2 : low
  const top = high > p95 + 2 * middle ? p95 + middle / 2 : high
  const air = (top - bottom || size) * 0.08
  return [bottom - air, top + air]
}

/** The round number a distance is walked in, in some `most` steps. */
export function roundStep(distance: number, most: number): number {
  const rough = distance / most
  if (!(rough > 0) || !Number.isFinite(rough)) return 0
  const unit = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 5, 10].map((n) => n * unit).find((n) => n >= rough) ?? 10 * unit
  return Number(step.toPrecision(12))
}

/** Round numbers for an axis, some `most` of them. */
export function ticks(from: number, to: number, most = 6): number[] {
  const step = roundStep(to - from, most)
  // Closer together than numbers can tell apart: counting them would never end.
  if (step <= Math.max(Math.abs(from), Math.abs(to)) * 1e-12) return []
  const out: number[] = []
  for (let i = Math.ceil(from / step); i * step <= to + step * 1e-9; i++)
    out.push(Number((i * step).toPrecision(12)))
  return out
}
