import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'

import { roundStep, ticks, type Curve } from '@/domain/formula'

import { axis, show } from './numbers'

export interface Series {
  name: ReactNode
  /** Its name for who hears it. */
  said: string
  /** Its place in what was asked for: its colour does not change if another is missing. */
  slot: number
  curve: Curve
  /** Its height at a place across, or null where it has none. */
  at: (x: number) => number | null
}

const TALL = 222
const RIGHT = 14
/** How wide a character of the axes is, next to its size. */
const CHARACTER = 0.6
/** Past three nobody can tell the colours apart. */
export const MOST_SERIES = 3

const cutTo = (label: string, most: number) =>
  label.length > most ? `${label.slice(0, Math.max(1, most - 1)).trimEnd()}…` : label
/** The names under the axis, cut in the middle where the end is what tells them apart. */
function cutAll(labels: readonly string[], most: number): string[] {
  const cut = labels.map((label) => cutTo(label, most))
  if (new Set(cut).size === new Set(labels).size) return cut
  const half = Math.floor((most - 1) / 2)
  return labels.map((label) =>
    label.length > most
      ? `${label.slice(0, half).trimEnd()}…${label.slice(-half).trimStart()}`
      : label,
  )
}

/**
 * Lines over two axes. What each is worth where the pointer (or the arrow keys) is goes in
 * the key above, whose place never changes, and where that is, over the line that marks it.
 */
export function Plot({
  label,
  series,
  across,
  up,
  marks,
  snap,
  sayX,
  say = show,
}: {
  label: string
  series: readonly Series[]
  across: [number, number]
  up: [number, number]
  /** What is written under the horizontal axis. */
  marks: readonly { at: number; label: string }[]
  /** The only places the pointer can stop at. */
  snap?: readonly number[]
  sayX: (x: number) => string
  say?: (value: number) => string
}) {
  const box = useRef<HTMLDivElement>(null)
  const clip = useId()
  const [{ width, size }, setSize] = useState({ width: 560, size: 12 })
  const [x, setX] = useState<number | null>(null)
  /** Only what the keys do is said: a pointer passing over would never stop talking. */
  const [said, setSaid] = useState('')
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const measure = () => {
      const text = element.querySelector('text')
      setSize({
        width: Math.max(200, element.clientWidth),
        size: text ? parseFloat(getComputedStyle(text).fontSize) || 12 : 12,
      })
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const letter = size * CHARACTER
  // The room over and under the drawing is that of what is written there, however big.
  const pad = { top: 12 + size, right: RIGHT, bottom: 14 + size }
  const height = TALL + pad.top + pad.bottom
  const [left, right] = across
  const [bottom, top] = up
  const rows = ticks(bottom, top, 5)
  const heights = axis(rows)
  const start = Math.max(28, 12 + Math.max(0, ...heights.map((one) => one.length)) * letter)
  const inner = { width: width - start - pad.right, height: TALL }
  const toX = (value: number) => start + ((value - left) / (right - left || 1)) * inner.width
  // Far outside is as good as outside, and a number a drawing can hold.
  const toY = (value: number) =>
    pad.top + Math.max(-50, Math.min(50, (top - value) / (top - bottom || 1))) * inner.height
  /** A label keeps inside the drawing, whatever its length. */
  const fit = (at: number, length: number) => {
    const half = (length * letter) / 2
    return Math.max(half, Math.min(width - half, toX(at)))
  }

  const last = Math.max(0, marks.length - 1)
  const most = Math.max(4, Math.min(16, Math.floor(inner.width / letter / 3)))
  const names = cutAll(
    marks.map((mark) => mark.label),
    most,
  )
  const written = marks.map((mark, i) => ({ at: mark.at, label: names[i]! }))
  const widest = Math.max(1, ...written.map((mark) => mark.label.length)) * letter + 10
  const every = Math.max(1, Math.ceil((widest * last) / inner.width))
  // The zero, when there is one, is never the one left out.
  const zeroAt = snap
    ? 0
    : Math.max(
        0,
        marks.findIndex((mark) => mark.at === 0),
      )

  const settle = (value: number) => {
    const inside = Math.min(right, Math.max(left, value))
    if (!snap || snap.length === 0) return inside
    return snap.reduce((a, b) => (Math.abs(b - inside) < Math.abs(a - inside) ? b : a))
  }
  function point(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const under = left + ((event.clientX - rect.left - start) / inner.width) * (right - left)
    // A pixel is not worth four decimals: the nearest round one.
    const step = snap ? 0 : roundStep(right - left, inner.width)
    setX(settle(step ? Number((Math.round(under / step) * step).toPrecision(12)) : under))
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && x !== null) {
      event.preventDefault()
      event.stopPropagation()
      return setX(null)
    }
    const by = { ArrowRight: 1, ArrowLeft: -1, Home: -Infinity, End: Infinity }[event.key]
    if (!by || event.metaKey || event.ctrlKey || event.altKey) return
    event.preventDefault()
    const step = snap ? 1 : roundStep(right - left, 50) || 1
    const from = x ?? settle((left + right) / 2)
    const next = settle(
      Number.isFinite(by)
        ? Number(((Math.round(from / step) + by) * step).toPrecision(12))
        : by > 0
          ? right
          : left,
    )
    setX(next)
    const values = series.map((one) => {
      const value = one.at(next)
      return `${one.said}: ${value === null ? 'sin valor' : say(value)}`
    })
    setSaid([sayX(next), ...values].join('. '))
  }

  const zero = bottom <= 0 && top >= 0
  const where = x === null ? '' : cutTo(sayX(x), Math.floor(inner.width / letter))
  return (
    <div className="plot" aria-live="off">
      <ul className="plot-key">
        {series.map((one) => {
          const value = x === null ? null : one.at(x)
          return (
            <li key={one.slot} data-series={one.slot + 1}>
              <span className="plot-name">{one.name}</span>
              <span className="plot-value">{value === null ? '' : say(value)}</span>
            </li>
          )
        })}
      </ul>
      <div
        ref={box}
        className="plot-area"
        role="img"
        aria-label={label}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onBlur={() => {
          setX(null)
          setSaid('')
        }}
        onPointerDown={point}
        onPointerMove={point}
        // A finger that lets go leaves what it was on; a tap somewhere else takes it away.
        onPointerLeave={(event) => event.pointerType === 'mouse' && setX(null)}
      >
        <svg width={width} height={height} aria-hidden="true">
          <clipPath id={clip}>
            <rect
              x={start - 4}
              y={pad.top - 4}
              width={inner.width + 8}
              height={inner.height + 8}
            />
          </clipPath>
          {rows.map((value, i) => (
            <g key={value}>
              <line
                className="plot-grid"
                x1={start}
                x2={width - pad.right}
                y1={toY(value)}
                y2={toY(value)}
              />
              <text x={start - 8} y={toY(value)} dy="0.32em" textAnchor="end">
                {heights[i]}
              </text>
            </g>
          ))}
          {written.map((mark, i) =>
            (i - zeroAt) % every === 0 ? (
              <text
                key={i}
                x={fit(mark.at, mark.label.length)}
                y={height - 8}
                textAnchor="middle"
              >
                {mark.label}
              </text>
            ) : null,
          )}
          <line
            className="plot-axis"
            x1={start}
            x2={width - pad.right}
            y1={zero ? toY(0) : height - pad.bottom}
            y2={zero ? toY(0) : height - pad.bottom}
          />
          {!snap && left < 0 && right > 0 ? (
            <line
              className="plot-axis"
              x1={toX(0)}
              x2={toX(0)}
              y1={pad.top}
              y2={height - pad.bottom}
            />
          ) : null}
          <g clipPath={`url(#${clip})`}>
            {series.map((one) =>
              one.curve.runs.map((run, j) => (
                <path
                  key={`${one.slot}-${j}`}
                  className="plot-line"
                  data-series={one.slot + 1}
                  // A value on its own is a dot: a line that goes nowhere, with round ends.
                  data-alone={run.length === 1 || undefined}
                  d={(run.length === 1 ? [run[0]!, run[0]!] : run)
                    .map(
                      ([a, b], k) =>
                        `${k ? 'L' : 'M'}${toX(a).toFixed(1)} ${toY(b).toFixed(1)}`,
                    )
                    .join('')}
                />
              )),
            )}
          </g>
          {x !== null ? (
            <>
              <line
                className="plot-cross"
                x1={toX(x)}
                x2={toX(x)}
                y1={pad.top}
                y2={height - pad.bottom}
              />
              <text
                className="plot-x"
                x={fit(x, where.length)}
                y={2 + size}
                textAnchor="middle"
              >
                {where}
              </text>
            </>
          ) : null}
          {series.map((one) => {
            const value = x === null ? null : one.at(x)
            if (x === null || value === null || value < bottom || value > top) return null
            return (
              <circle
                key={one.slot}
                className="plot-dot"
                data-series={one.slot + 1}
                cx={toX(x)}
                cy={toY(value)}
                r={5}
              />
            )
          })}
        </svg>
      </div>
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
    </div>
  )
}
