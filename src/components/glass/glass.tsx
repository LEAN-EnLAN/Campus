import { useEffect, useRef, useState, type RefObject } from 'react'

import { useFreshWeather } from '@/lib/weather/weather'

import {
  addPiece,
  canDrawGlass,
  drawPane,
  drift,
  dropBackdrop,
  redraw,
  resizeBackdrop,
  setBackdrop,
  setWeather,
  type Piece,
} from './engine'
import { partAt } from './scene'

const PLAIN = '(prefers-reduced-transparency: reduce), (forced-colors: active)'
/** Who asked the system for less transparency, or for its own colours, gets solid surfaces. */
const wantsGlass = () => canDrawGlass() && !window.matchMedia(PLAIN).matches

/** A computed colour as three 0–1 numbers. */
export function readColor(element: Element, property: string): readonly number[] {
  const value = getComputedStyle(element).getPropertyValue(property).trim()
  const hex = /^#([0-9a-f]{6})$/i.exec(value)?.[1]
  if (!hex) return [1, 1, 1]
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
}

/**
 * The light of the hour behind everything, and with `weather` the sky over Rosario
 * in front of it. One per window, never read aloud.
 */
export function Backdrop({ full, weather = false }: { full: boolean; weather?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const skyRef = useRef<HTMLCanvasElement>(null)
  const sky = useFreshWeather(weather && wantsGlass())
  const [part, setPart] = useState(() => partAt(new Date()))

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !wantsGlass()) return
    const root = document.documentElement
    const paint = () =>
      setBackdrop(
        canvas,
        { dark: root.dataset.theme === 'dark', part, full },
        readColor(canvas, '--glass-body'),
      )
    paint()
    // Theme and accent live on <html>; both change what the glass shows.
    const looks = new MutationObserver(paint)
    looks.observe(root, { attributeFilter: ['data-theme', 'data-accent'] })
    return () => {
      looks.disconnect()
      dropBackdrop(canvas)
    }
  }, [part, full])

  useEffect(() => {
    if (!wantsGlass()) return
    let timer = 0
    const onResize = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(resizeBackdrop, 60)
    }
    // Capture: panes scroll inside their own boxes too, and scroll does not bubble.
    window.addEventListener('scroll', redraw, { capture: true, passive: true })
    window.addEventListener('resize', onResize)
    // Back at the window: the hour may be another, and the clouds go on.
    const onReturn = () => {
      setPart(partAt(new Date()))
      // WebKit says "focus" a moment before the document has it.
      window.setTimeout(drift, 100)
    }
    const still = window.matchMedia('(prefers-reduced-motion: reduce)')
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('focus', onReturn)
    window.addEventListener('blur', drift)
    still.addEventListener('change', drift)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('scroll', redraw, { capture: true })
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('focus', onReturn)
      window.removeEventListener('blur', drift)
      still.removeEventListener('change', drift)
    }
  }, [])

  useEffect(() => {
    if (skyRef.current && wantsGlass()) setWeather(skyRef.current, sky)
  }, [sky])
  useEffect(() => {
    const canvas = skyRef.current
    return () => {
      if (canvas && wantsGlass()) setWeather(canvas, null)
    }
  }, [])

  return (
    <>
      <canvas ref={ref} className="glass-backdrop" aria-hidden="true" />
      <canvas ref={skyRef} className="glass-backdrop" aria-hidden="true" />
    </>
  )
}

/** Keeps `draw` on the shared redraw list while its element is on screen. */
export function useGlassPiece(
  ref: RefObject<HTMLCanvasElement | null>,
  draw: (canvas: HTMLCanvasElement) => void,
) {
  const latest = useRef(draw)
  useEffect(() => {
    latest.current = draw
    redraw()
  }, [draw])

  useEffect(() => {
    const canvas = ref.current
    const host = canvas?.parentElement
    if (!canvas || !host || !wantsGlass()) return
    const piece: Piece = { canvas, visible: true, draw: () => latest.current(canvas) }
    const remove = addPiece(piece)
    const sizes = new ResizeObserver(redraw)
    sizes.observe(host)
    const seen = new IntersectionObserver(([entry]) => {
      piece.visible = entry?.isIntersecting ?? true
      if (piece.visible) redraw()
    })
    seen.observe(host)
    return () => {
      remove()
      sizes.disconnect()
      seen.disconnect()
    }
  }, [ref])
}

/** One glass for every pane, whatever its size: they are cut from the same sheet. */
const BEVEL = 12
const FILL = 0.42

function drawFill(canvas: HTMLCanvasElement) {
  const host = canvas.parentElement!
  const box = host.getBoundingClientRect()
  const half = box.height / 2
  const radius = Math.min(parseFloat(getComputedStyle(host).borderTopLeftRadius) || 0, half)
  if (drawPane(canvas, box, { radius, bevel: Math.min(BEVEL, half), fill: FILL }))
    host.dataset.glass = 'on'
}

/**
 * The glass itself: put it first inside an element with a border radius, and the
 * element becomes a pane. Without WebGL the CSS recipe on `.glass` stays.
 */
export function GlassFill() {
  const ref = useRef<HTMLCanvasElement>(null)
  useGlassPiece(ref, drawFill)
  return <canvas ref={ref} className="glass-fill" aria-hidden="true" />
}
