import { Fragment, useEffect, useRef } from 'react'

/**
 * A section's title. The first time it comes into view its lines rise, one after the
 * other, from behind their own edge.
 *
 * It is only ever hidden while it waits below the window: one already on screen, one
 * above, or one for someone who asked for less motion, is simply there.
 */
export function Title({ id, children }: { id: string; children: string }) {
  const ref = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const title = ref.current
    if (!title || typeof IntersectionObserver === 'undefined') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true) return
    if (title.getBoundingClientRect().top < innerHeight) return

    title.dataset.rise = 'waiting'
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return
        observer.disconnect()
        // The lines are the ones the window's width made, so they are read now.
        let line = -1
        let top = -Infinity
        for (const word of title.children as HTMLCollectionOf<HTMLElement>) {
          if (word.offsetTop > top) line++
          top = word.offsetTop
          word.style.setProperty('--line', String(line))
        }
        title.dataset.rise = 'rising'
      },
      { rootMargin: '0px 0px -12% 0px' },
    )
    observer.observe(title)
    return () => {
      observer.disconnect()
      delete title.dataset.rise
    }
  }, [])

  return (
    <h2 ref={ref} id={id} className="display lp-h2">
      {children.split(' ').map((word, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span>
            <span>{word}</span>
          </span>
        </Fragment>
      ))}
    </h2>
  )
}
