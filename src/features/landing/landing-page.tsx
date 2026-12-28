import { useEffect } from 'react'

import { Backdrop } from '@/components/glass/glass'
import { buttonVariants } from '@/components/ui/button'

import { Download } from './download'
import { Film } from './film'
import { Finals } from './finals'
import { landingLinks, WHATSAPP_DISPLAY } from './landing-links'
import { Notes } from './notes'
import { Title } from './title'
import { TopBar } from './top-bar'
import { useLandingMeta } from './use-landing-meta'
import { YourPart } from './your-part'

/**
 * The public page. It opens with the group of a proyecto final and what it leaves you;
 * then Campus itself, filmed; then one thing to touch for each of what it does. One idea
 * and one object per section, and hardly a word: what needs explaining is redone.
 *
 * Nothing here is a testimonial, a count or a promise: the numbers come from the domain
 * and the catalog, and what each place lacks is said next to its button.
 */
export function LandingPage() {
  useLandingMeta()

  // A link to a section: the browser looked for it before the page was drawn.
  useEffect(() => {
    if (!location.hash || scrollY > 0) return
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' })
  }, [])

  return (
    <div className="campus-landing">
      <Backdrop full />
      <a href="#contenido" className="skip-link">
        Saltar al contenido
      </a>
      <TopBar />
      <main id="contenido">
        <YourPart />
        <Film />
        <Finals />
        <Notes />
        <Download />
      </main>
      <footer className="lp-end">
        <Title id="lp-end">Hacé tu parte. Después, a boludear.</Title>
        <a
          className={buttonVariants({ variant: 'primary', size: 'lg' })}
          href={landingLinks.demo}
        >
          Probar la demo
        </a>
        <img src="/landing/alfajor.webp" alt="" width="900" height="695" loading="lazy" />
        <div className="lp-foot">
          <p>Lo hacemos estudiantes, en Rosario.</p>
          <a href={landingLinks.whatsapp} rel="noopener">
            WhatsApp {WHATSAPP_DISPLAY}
          </a>
        </div>
      </footer>
    </div>
  )
}
