import { useEffect, useRef, type PointerEvent } from 'react'

import { addPiece, canDrawGlass, drawBall, redraw, type Piece } from '@/components/glass/engine'
import { readColor } from '@/components/glass/glass'

import { ArtIcon } from './icon'

export type FocusOrbState = 'idle' | 'running' | 'paused' | 'break' | 'done'

const symbols = {
  idle: 'jugar',
  running: 'pausa',
  paused: 'jugar',
  break: 'noche',
  done: 'listo',
} as const

const LIQUID = {
  idle: '--color-accent',
  running: '--color-accent',
  paused: '--color-ink-faint',
  break: '--color-success',
  done: '--color-success',
} as const

/** Enough at the bottom to see there is something in it. */
const PUDDLE = 0.17
const REST: readonly [number, number] = [-0.55, -0.83]
const FRAME = 1000 / 30

/**
 * The button that is also the clock: a glass ball that fills while you study.
 *
 * It only animates while something is moving in it (a block running, the level
 * settling, a hand on it). The canvas is decoration; time, action and state are
 * the text and the label.
 */
export function FocusOrb({
  state,
  progress,
  label,
  value,
  onClick,
  className,
}: {
  state: FocusOrbState
  progress: number
  label: string
  value: string
  onClick: () => void
  className?: string
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const full = state === 'done' ? 1 : Math.min(1, Math.max(0, progress || 0))
  const target = Math.max(PUDDLE, full * 0.96)
  const goal = useRef({ target, moving: state === 'running', state })
  const body = useRef({ level: target, sway: 0.25, lamp: [...REST] as [number, number] })
  const lamp = useRef(REST)
  const wake = useRef<() => void>(() => undefined)

  useEffect(() => {
    goal.current = { target, moving: state === 'running', state }
    wake.current()
  }, [target, state])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !canDrawGlass()) return
    const host = canvas.parentElement!
    const still = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    let last = 0

    const piece: Piece = {
      canvas,
      visible: true,
      draw() {
        const b = body.current
        const drawn = drawBall(canvas, canvas.getBoundingClientRect(), {
          color: readColor(host, LIQUID[goal.current.state]),
          level: b.level,
          time: performance.now() / 1000,
          sway: still.matches ? 0 : b.sway,
          lamp: b.lamp,
        })
        if (drawn) host.dataset.glass = 'on'
      },
    }

    function step(at: number) {
      frame = 0
      if (at - last < FRAME) {
        frame = requestAnimationFrame(step)
        return
      }
      last = at
      const { target: to, moving } = goal.current
      const b = body.current
      const calm = moving ? 0.55 : 0.12
      if (still.matches) Object.assign(b, { level: to, sway: 0, lamp: [...REST] })
      b.level += (to - b.level) * 0.12
      b.sway += (calm - b.sway) * 0.045
      b.lamp[0] += (lamp.current[0] - b.lamp[0]) * 0.18
      b.lamp[1] += (lamp.current[1] - b.lamp[1]) * 0.18
      piece.draw()
      const settling =
        Math.abs(to - b.level) > 0.0015 ||
        Math.abs(calm - b.sway) > 0.02 ||
        Math.hypot(lamp.current[0] - b.lamp[0], lamp.current[1] - b.lamp[1]) > 0.01
      if (!still.matches && (moving || settling)) frame = requestAnimationFrame(step)
    }
    wake.current = () => {
      if (!frame) frame = requestAnimationFrame(step)
    }

    const remove = addPiece(piece)
    const sizes = new ResizeObserver(redraw)
    sizes.observe(host)
    wake.current()
    return () => {
      cancelAnimationFrame(frame)
      frame = 0
      wake.current = () => undefined
      sizes.disconnect()
      remove()
    }
  }, [])

  /** The light follows the hand, and the liquid notices it. */
  function follow(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType === 'touch') return
    const box = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - box.left) / box.width - 0.5
    const y = (event.clientY - box.top) / box.height - 0.5
    const far = Math.hypot(x, y)
    lamp.current = far > 0.08 ? [x / far, y / far] : REST
    body.current.sway = Math.min(1, body.current.sway + 0.03)
    wake.current()
  }

  return (
    <button
      type="button"
      className={`art-orb ${className ?? ''}`}
      aria-label={`${label}: ${value}`}
      data-state={state}
      onPointerMove={follow}
      onPointerLeave={() => {
        lamp.current = REST
        wake.current()
      }}
      onClick={() => {
        body.current.sway = 1.6
        wake.current()
        onClick()
      }}
    >
      <canvas ref={canvasRef} className="art-ball" aria-hidden="true" />
      <span className="art-face" aria-hidden="true">
        <span className="art-value">{value}</span>
        <span className="art-label">
          <ArtIcon className="art-symbol" name={symbols[state]} active />
          {label}
        </span>
      </span>
    </button>
  )
}
