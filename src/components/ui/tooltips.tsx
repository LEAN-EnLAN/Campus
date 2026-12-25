import { useEffect, useRef } from 'react'

const WAIT_MS = 450
/** Coming from another one: no wait, the student is reading along the row. */
const WARM_MS = 600
const GAP = 6

/**
 * Every `title=""` in the app, drawn as ours instead of as the system's yellow
 * note. One listener for the whole page, so a new `title` needs nothing else.
 *
 * The attribute is lifted off only while its tooltip shows (or the browser would
 * draw a second one) and put back right after, so it still names the control for
 * assistive tech. Keyboard focus shows it too, which the native one never did.
 */
export function Tooltips() {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const tip = ref.current
    if (!tip || typeof tip.showPopover !== 'function') return
    let owner: Element | null = null
    let words = ''
    let timer = 0
    let shown = false
    let closedAt = 0

    const hide = () => {
      window.clearTimeout(timer)
      if (owner && !owner.hasAttribute('title')) owner.setAttribute('title', words)
      owner = null
      if (!shown) return
      shown = false
      closedAt = performance.now()
      if (tip.isConnected) tip.hidePopover()
    }

    const show = (target: Element) => {
      tip.textContent = words
      tip.showPopover()
      shown = true
      const at = target.getBoundingClientRect()
      const own = tip.getBoundingClientRect()
      const below = at.bottom + GAP + own.height <= window.innerHeight - GAP
      const left = at.left + at.width / 2 - own.width / 2
      tip.style.top = `${below ? at.bottom + GAP : at.top - GAP - own.height}px`
      tip.style.left = `${Math.max(GAP, Math.min(left, window.innerWidth - own.width - GAP))}px`
    }

    const consider = (target: EventTarget | null) => {
      if (!(target instanceof Element) || owner?.contains(target)) return
      const next = target.closest('[title]')
      const says = next?.getAttribute('title')?.trim()
      hide()
      if (!next || !says) return
      owner = next
      words = says
      next.removeAttribute('title')
      const wait = performance.now() - closedAt < WARM_MS ? 0 : WAIT_MS
      timer = window.setTimeout(() => next.isConnected && show(next), wait)
    }

    const onOver = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') consider(event.target)
    }
    const onOut = (event: PointerEvent) => {
      const to = event.relatedTarget
      if (owner && !(to instanceof Node && owner.contains(to))) hide()
    }
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.matches(':focus-visible'))
        consider(event.target)
    }
    const on = { capture: true, passive: true }
    document.addEventListener('pointerover', onOver, on)
    document.addEventListener('pointerout', onOut, on)
    document.addEventListener('focusin', onFocus, on)
    for (const event of ['focusout', 'pointerdown', 'keydown', 'scroll'] as const)
      document.addEventListener(event, hide, on)
    return () => {
      hide()
      document.removeEventListener('pointerover', onOver, on)
      document.removeEventListener('pointerout', onOut, on)
      document.removeEventListener('focusin', onFocus, on)
      for (const event of ['focusout', 'pointerdown', 'keydown', 'scroll'] as const)
        document.removeEventListener(event, hide, on)
    }
  }, [])

  return <div ref={ref} popover="manual" aria-hidden="true" className="tip" />
}
