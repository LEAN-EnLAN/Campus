import { useMemo, useState, type CSSProperties } from 'react'

import { Formula } from '@/components/math'
import {
  heights,
  parseFormula,
  roundStep,
  sample,
  ticks,
  type Formula as Parsed,
} from '@/domain/formula'
import { sayMath } from '@/domain/say-math'
import { Inline } from '@/features/assistant/rich-text'

import { amount, show, withUnit } from './numbers'
import { MOST_SERIES, Plot, type Series } from './plot'
import type { BarsData, Function, Knob, LinesData } from './read'
import { Wide } from './wide'

/** Only the letters it has: one that moves nothing is not shown. */
export function readable({ expresiones, perillas }: Function) {
  const names = ['x', ...perillas.map((knob) => knob.nombre)]
  const formulas = expresiones.slice(0, MOST_SERIES).flatMap((text, slot) => {
    const formula = parseFormula(text, names)
    return formula ? [{ slot, text, formula }] : []
  })
  const used = perillas.filter((knob) =>
    // Without a value for it, whoever uses it has none.
    formulas.some(({ formula }) => {
      const without = Object.fromEntries(perillas.map((one) => [one.nombre, one.valor]))
      delete without[knob.nombre]
      return [0.3, 1.7, -0.6].every((x) => Number.isNaN(formula({ ...without, x })))
    }),
  )
  return { formulas, perillas: used }
}

/** One or more functions of x, with letters the student can move and see what changes. */
export function FunctionPlot({ data }: { data: Function }) {
  const { desde: left, hasta: right } = data
  const [moved, setMoved] = useState<Record<string, number>>({})
  // The same data comes as new objects while the rest of the answer arrives.
  const key = JSON.stringify(data)
  const { formulas, perillas } = useMemo(() => readable(JSON.parse(key) as Function), [key])
  const up = useMemo(
    () =>
      room(
        formulas.map((one) => one.formula),
        perillas,
        left,
        right,
      ),
    [formulas, perillas, left, right],
  )
  const values = Object.fromEntries(
    perillas.map((knob) => [knob.nombre, moved[knob.nombre] ?? knob.valor]),
  )
  const series: Series[] = formulas.map(({ slot, text, formula }) => ({
    name: <Formula tex={formula.tex} />,
    said: text,
    slot,
    curve: sample((x) => formula({ ...values, x }), left, right),
    at: (x) => {
      const y = formula({ ...values, x })
      return Number.isFinite(y) ? y : null
    },
  }))
  return (
    <figure className="piece">
      <Plot
        label={`Gráfico de ${formulas.map((one) => one.text).join(' y ')}, con x de ${show(left)} a ${show(right)}`}
        series={series}
        across={[left, right]}
        up={up}
        marks={ticks(left, right, 8).map((at) => ({ at, label: show(at) }))}
        sayX={(x) => `x = ${show(x)}`}
      />
      {perillas.length > 0 ? (
        <div className="knobs">
          {perillas.map((knob) => (
            <Letter
              key={knob.nombre}
              knob={knob}
              value={values[knob.nombre]!}
              onChange={(value) => setMoved({ ...moved, [knob.nombre]: value })}
            />
          ))}
        </div>
      ) : null}
    </figure>
  )
}

function Letter({
  knob: { nombre, min, max },
  value,
  onChange,
}: {
  knob: Knob
  value: number
  onChange: (value: number) => void
}) {
  return (
    <label>
      <i>{nombre}</i>
      <input
        type="range"
        min={min}
        max={max}
        // A round one, so that it stops at 0, at 1 and at 2.
        step={roundStep(max - min, 100) || 'any'}
        value={value}
        aria-valuetext={show(value)}
        style={{ '--fill': (value - min) / (max - min) } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <output aria-live="off">{show(value)}</output>
    </label>
  )
}

/**
 * How high the drawing is. It does not follow the letters: if it did, nothing would seem to
 * move. It has room for what they do, up to half as much again on either side of what is seen first.
 */
function room(
  formulas: readonly Parsed[],
  perillas: readonly Knob[],
  left: number,
  right: number,
): [number, number] {
  const start = Object.fromEntries(perillas.map((knob) => [knob.nombre, knob.valor]))
  const seen = (values: Record<string, number>) =>
    formulas.map((formula) => sample((x) => formula({ ...values, x }), left, right, 60))
  const [low, high] = heights(seen(start))
  const more = (high - low) / 2
  const ends = perillas
    .flatMap((knob) => [knob.min, knob.max].map((end) => ({ ...start, [knob.nombre]: end })))
    .map((values) => heights(seen(values)))
  return [
    Math.max(low - more, Math.min(low, ...ends.map((one) => one[0]))),
    Math.min(high + more, Math.max(high, ...ends.map((one) => one[1]))),
  ]
}

/** The unit may wrap; a number cut in two would be read as another one. */
function Amount({ value, unit }: { value: number; unit: string }) {
  const written = withUnit(amount(value), unit)
  if (written.startsWith(unit)) return <span className="bars-number">{written}</span>
  const number = written.slice(0, -unit.length)
  return (
    <span>
      <span className="bars-number">{number.trimEnd()}</span> {unit}
    </span>
  )
}

/** Amounts of the same thing, side by side. Every one is written, so there is no axis. */
export function Bars({ data: { titulo, unidad, filas } }: { data: BarsData }) {
  const values = filas.map((one) => one.valor ?? 0)
  // What is below zero grows to the other side of it.
  const [low, high] = [Math.min(0, ...values), Math.max(0, ...values)]
  const share = (value: number) => (value / (high - low || 1)) * 100
  return (
    <figure className="piece">
      {titulo ? (
        <figcaption>
          <Inline text={titulo} />
        </figcaption>
      ) : null}
      <dl className="bars" data-below={low < 0 || undefined}>
        {filas.map(({ nombre, valor }, i) => (
          <div key={i}>
            <dt>
              <Inline text={nombre} />
            </dt>
            <dd>
              <span
                className="bars-track"
                aria-hidden="true"
                style={{ '--zero': `${share(-low)}%` } as CSSProperties}
              >
                {valor ? (
                  <span
                    className="bars-bar"
                    data-below={valor < 0 || undefined}
                    style={{
                      width: `${Math.abs(share(valor))}%`,
                      marginLeft: `${share(Math.min(valor, 0) - low)}%`,
                    }}
                  />
                ) : null}
              </span>
              {valor === null ? (
                <span className="bars-none">sin dato</span>
              ) : (
                <Amount value={valor} unit={unidad} />
              )}
            </dd>
          </div>
        ))}
      </dl>
    </figure>
  )
}

/** Each stretch with all its values: over a missing one nothing is drawn. */
function runsOf(values: readonly (number | null)[]): [number, number][][] {
  const runs: [number, number][][] = [[]]
  values.forEach((value, i) => {
    if (value === null) runs.push([])
    else runs.at(-1)!.push([i, value])
  })
  return runs.filter((run) => run.length > 0)
}

/** How something changes, step after step. */
export function Lines({ data: { titulo, etiquetas, series } }: { data: LinesData }) {
  const shown = series.slice(0, MOST_SERIES)
  const all = shown.flatMap((one) => one.valores.filter((value) => value !== null))
  const [low, high] = [Math.min(...all), Math.max(...all)]
  const air = (high - low || Math.abs(high) || 8) * 0.12
  const labels = etiquetas.map(sayMath)
  const table = (
    <table>
      <thead>
        <tr>
          <td />
          {series.map((one, i) => (
            <th key={i} scope="col">
              <Inline text={one.nombre} />
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {etiquetas.map((name, i) => (
          <tr key={i}>
            <th scope="row">
              <Inline text={name} />
            </th>
            {series.map(({ valores }, j) => {
              const value = valores[i] ?? null
              return <td key={j}>{value === null ? 'sin dato' : amount(value)}</td>
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
  return (
    <figure className="piece">
      {titulo ? (
        <figcaption>
          <Inline text={titulo} />
        </figcaption>
      ) : null}
      <Plot
        label={sayMath(titulo) || 'Gráfico'}
        series={shown.map(({ nombre, valores }, slot) => ({
          name: <Inline text={nombre} />,
          said: sayMath(nombre),
          slot,
          curve: { runs: runsOf(valores) },
          at: (x) => valores[x] ?? null,
        }))}
        across={[0, etiquetas.length - 1]}
        // What does not cross zero starts at it: the slope is not made to look steeper.
        up={[low >= 0 ? 0 : low - air, high <= 0 && low < 0 ? 0 : high + air]}
        marks={labels.map((label, at) => ({ at, label }))}
        snap={etiquetas.map((_, i) => i)}
        sayX={(x) => labels[x] ?? ''}
        say={amount}
      />
      {/* More lines than colours: the rest is not left out, it is read here. */}
      {series.length > MOST_SERIES ? (
        <Wide label={sayMath(titulo) || 'Tabla'}>{table}</Wide>
      ) : (
        <div className="sr-only">{table}</div>
      )}
    </figure>
  )
}
