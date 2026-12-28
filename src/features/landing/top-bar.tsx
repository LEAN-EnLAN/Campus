import { useEffect, useRef, useState, type CSSProperties } from 'react'

import { CampusLogo } from '@/components/brand/campus-logo'
import { useLiquid, type LiquidShape } from '@/components/glass/liquid'
import { buttonVariants } from '@/components/ui/button'

import { landingLinks } from './landing-links'

const SECTIONS = [
  { id: 'video', name: 'Video' },
  { id: 'finales', name: 'Finales' },
  { id: 'notas', name: 'Notas' },
  { id: 'descargar', name: 'Descargar' },
] as const

const BAR: LiquidShape = { rim: 16, bend: 26, blur: 7 }

/**
 * One pane of glass over the page: what passes behind bends at its rim. The thumb goes to
 * the link you point at and rests on the section you are reading.
 */
export function TopBar() {
  const bar = useRef<HTMLElement>(null)
  useLiquid(bar, BAR)
  const reading = useReading()
  const [pointed, setPointed] = useState<number | null>(null)
  const at = pointed ?? reading

  return (
    <header ref={bar} className="lp-top">
      <a href="/" aria-label="Campus, inicio">
        <CampusLogo wordmark />
      </a>
      <nav
        aria-label="Secciones"
        style={{ '--at': at ?? 0 } as CSSProperties}
        data-at={at ?? undefined}
        onPointerLeave={() => setPointed(null)}
        onBlur={() => setPointed(null)}
      >
        <span className="lp-thumb" aria-hidden="true" />
        {SECTIONS.map(({ id, name }, i) => (
          <a
            key={id}
            href={`#${id}`}
            aria-current={reading === i ? 'location' : undefined}
            onPointerEnter={(event) => {
              if (event.pointerType !== 'touch') setPointed(i)
            }}
            onFocus={() => setPointed(i)}
          >
            {name}
          </a>
        ))}
      </nav>
      <div>
        <a
          className={buttonVariants({ variant: 'ghost', className: 'lp-in' })}
          href={landingLinks.signIn}
        >
          Entrar
        </a>
        <a className={buttonVariants({ variant: 'primary' })} href={landingLinks.demo}>
          Probar la demo
        </a>
      </div>
    </header>
  )
}

/** The section in the middle of the window, if it is one of the bar's. */
function useReading(): number | null {
  const [reading, setReading] = useState<number | null>(null)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          const i = SECTIONS.findIndex((section) => section.id === target.id)
          setReading((now) => (isIntersecting ? i : now === i ? null : now))
        }
      },
      { rootMargin: '-45% 0px -54%' },
    )
    for (const { id } of SECTIONS) {
      const section = document.getElementById(id)
      if (section) observer.observe(section)
    }
    return () => observer.disconnect()
  }, [])
  return reading
}
