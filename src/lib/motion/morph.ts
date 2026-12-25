import { flushSync } from 'react-dom'

const isStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Between screens (`styles/motion.css`): not for whoever asked for stillness. */
export function canTransition(): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof document.startViewTransition === 'function' &&
    !isStill()
  )
}

/** A spring from tokens.css, as the two things an animation wants. */
function spring(name: string): { duration: number; easing: string } | null {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const [, ms, easing] = /^([\d.]+)ms\s+([\s\S]+)$/.exec(value) ?? []
  return ms && easing ? { duration: Number(ms), easing } : null
}

/**
 * A change after which `selector` is still there but somewhere else and another size:
 * the ball on the card becomes the ball of the block. It travels itself, alive, not a
 * picture of it, and what appears around it fades in.
 */
export function morph(selector: string, change: () => void): void {
  const element = document.querySelector<HTMLElement>(selector)
  const from = element?.getBoundingClientRect()
  flushSync(change)
  const timing = spring('--spring-soft')
  if (!element?.isConnected || !from || !timing || !element.animate || isStill()) return

  const to = element.getBoundingClientRect()
  if (to.width === 0) return
  const x = from.left + from.width / 2 - (to.left + to.width / 2)
  const y = from.top + from.height / 2 - (to.top + to.height / 2)
  element.animate(
    { transform: [`translate(${x}px, ${y}px) scale(${from.width / to.width})`, 'none'] },
    timing,
  )
  const holder = element.parentElement
  for (const around of [
    ...(holder?.children ?? []),
    ...(holder?.parentElement?.children ?? []),
  ])
    if (!around.contains(element))
      around.animate({ opacity: [0, 0, 1] }, { duration: timing.duration / 2 })
}
