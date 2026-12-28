import { useEffect, useRef, useState, type RefObject } from 'react'

import { redraw } from '@/components/glass/engine'
import { NATIVE_RAIL } from '@/lib/native/window'

const KEY = 'campus.rail'
/** How close to the edge of the window the pointer has to be for a hidden rail to come. */
const EDGE = 6
/** Where the bar the window draws ends: its page has no box to measure. */
const NATIVE_RIGHT = 252
/** The menu and the page may both hear one ⌘B. */
const ONCE = 200

/**
 * The side bar, shown or put away (⌘B), remembered on this device. Put away, it comes
 * back over the page while the pointer is at the edge of the window, and leaves with it.
 */
export function useRail(rail: RefObject<HTMLElement | null>) {
  const [hidden, setHidden] = useState(() => localStorage.getItem(KEY) === 'hidden')
  const [peeking, setPeeking] = useState(false)

  const last = useRef(-ONCE)
  function toggle() {
    if (performance.now() - last.current < ONCE) return
    last.current = performance.now()
    setPeeking(false)
    setHidden((was) => {
      localStorage.setItem(KEY, was ? 'shown' : 'hidden')
      return !was
    })
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return
      if (event.key.toLowerCase() !== 'b' || event.defaultPrevented) return
      event.preventDefault()
      toggle()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (!hidden) return
    function onMove(event: PointerEvent) {
      if (event.pointerType !== 'mouse') return
      if (event.clientX <= EDGE) return setPeeking(true)
      const right = NATIVE_RAIL ? NATIVE_RIGHT : rail.current?.getBoundingClientRect().right
      if (right && right > 0 && event.clientX > right + 24) setPeeking(false)
    }
    document.addEventListener('pointermove', onMove)
    return () => document.removeEventListener('pointermove', onMove)
  }, [hidden, rail])

  // With reduced motion it jumps, and no transition says it moved.
  useEffect(() => redraw(), [hidden, peeking])

  // Glass shows what is behind it: while it travels, that changes every frame.
  useEffect(() => {
    const element = rail.current
    if (!element) return
    let frame = 0
    const follow = () => {
      redraw()
      frame = requestAnimationFrame(follow)
    }
    const own = (event: TransitionEvent) => event.target === element
    const start = (event: TransitionEvent) => {
      if (own(event) && !frame) follow()
    }
    const stop = (event: TransitionEvent) => {
      if (!own(event)) return
      cancelAnimationFrame(frame)
      frame = 0
      redraw()
    }
    element.addEventListener('transitionrun', start)
    element.addEventListener('transitionend', stop)
    element.addEventListener('transitioncancel', stop)
    return () => {
      cancelAnimationFrame(frame)
      element.removeEventListener('transitionrun', start)
      element.removeEventListener('transitionend', stop)
      element.removeEventListener('transitioncancel', stop)
    }
  }, [rail])

  return { hidden, peeking, toggle }
}
