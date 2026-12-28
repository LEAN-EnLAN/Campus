import { useEffect, type RefObject } from 'react'

import { prefersStill } from './still'

/** A pendulum: what brings it back, what stops it, and the most it opens, in degrees. */
const PULL = 38
const DRAG = 2.1
const WIDEST = 16

/**
 * What hangs from the line swings: a pointer that passes pushes it, and so does the page
 * when it is scrolled. Each `[data-hung]` gets its angle in `--swing`. Nothing runs while
 * they are all still.
 */
export function useSwing(line: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = line.current
    if (!element || typeof IntersectionObserver === 'undefined' || prefersStill()) return
    const hung = [...element.querySelectorAll<HTMLElement>('[data-hung]')].map((sheet) => ({
      sheet,
      angle: 0,
      speed: 0,
    }))
    let frame = 0
    let last = 0

    function step(now: number) {
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now
      let moving = false
      for (const one of hung) {
        one.speed += (-PULL * one.angle - DRAG * one.speed) * dt
        one.angle = Math.max(-WIDEST, Math.min(WIDEST, one.angle + one.speed * dt))
        if (Math.abs(one.angle) > 0.04 || Math.abs(one.speed) > 0.2) moving = true
        else one.angle = one.speed = 0
        one.sheet.style.setProperty('--swing', `${one.angle.toFixed(2)}deg`)
      }
      frame = moving ? requestAnimationFrame(step) : 0
    }
    function wake() {
      if (frame) return
      last = performance.now()
      frame = requestAnimationFrame(step)
    }

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || !event.movementX) return
      const at = hung.find(({ sheet }) => sheet.contains(event.target as Node))
      if (!at) return
      // Hung from the top: pushed to the right, the bottom goes right.
      at.speed -= Math.max(-14, Math.min(14, event.movementX)) * 1.6
      wake()
    }
    let seen = false
    let top = scrollY
    const onScroll = () => {
      const by = scrollY - top
      top = scrollY
      if (!seen || !by) return
      hung.forEach((one, i) => {
        one.speed += Math.max(-30, Math.min(30, by)) * (i % 2 ? 0.16 : -0.22)
      })
      wake()
    }
    const observer = new IntersectionObserver(([entry]) => {
      seen = entry?.isIntersecting ?? false
    })
    observer.observe(element)
    element.addEventListener('pointermove', onMove)
    addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      element.removeEventListener('pointermove', onMove)
      removeEventListener('scroll', onScroll)
    }
  }, [line])
}
