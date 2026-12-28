import { Plus } from 'lucide-react'

import { buttonVariants } from '@/components/ui/button'

import { LANDING_PLANS } from './catalog-plans'
import { landingLinks } from './landing-links'
import { Title } from './title'

/** Each with what it does not have yet, next to its button. */
const PLACES = [
  {
    name: 'Demo',
    line: 'Cerrás la pestaña y no queda nada.',
    action: 'Probar la demo',
    href: landingLinks.demo,
  },
  {
    name: 'Web y celu',
    line: 'Queda en tu cuenta. Lo mismo en la compu y en el celu.',
    action: 'Crear cuenta gratis',
    href: landingLinks.signUp,
  },
  {
    name: 'Windows',
    line: 'Queda en tu compu. Anda sin internet.',
    action: 'Descargar para Windows',
    href: landingLinks.windows,
  },
] as const

const FAQ = [
  {
    q: '¿Quién ve mis datos?',
    a: 'Vos. Desde Ajustes podés descargar todo o borrar tu cuenta. Las métricas de uso se mandan solo si das permiso.',
  },
  { q: '¿Y la IA?', a: 'Usás tu propia clave y le pagás directo al proveedor.' },
  {
    q: '¿Me inscribe en Guaraní?',
    a: 'No. En SYSACAD tampoco, ni te consigue cupo. Y a los otros dos no los hace laburar nadie.',
  },
] as const

const readOn = new Intl.DateTimeFormat('es-AR', { dateStyle: 'long' })
/** The ones with everything published come first. */
const PLANS = [...LANDING_PLANS].sort(
  (a, b) => Number(b.prerequisitesKnown) - Number(a.prerequisitesKnown),
)

/** Where to have it, which plans it brings, and the three things everyone asks. */
export function Download() {
  return (
    <section id="descargar" aria-labelledby="lp-free" className="lp-free">
      <div className="lp-head">
        <Title id="lp-free">Es gratis.</Title>
      </div>
      <ul className="lp-places">
        {PLACES.map(({ name, line, action, href }, i) => (
          <li key={name}>
            <h3 className="display">{name}</h3>
            <p>{line}</p>
            <a
              className={buttonVariants({
                variant: i === 0 ? 'primary' : 'secondary',
                size: 'lg',
              })}
              href={href}
            >
              {action}
            </a>
          </li>
        ))}
      </ul>
      <div className="lp-small">
        <ul className="lp-plans" aria-label="Carreras cargadas">
          {PLANS.map((plan) => (
            <li key={plan.id}>
              <h3>{plan.program}</h3>
              <p>
                {plan.institution}, {plan.unit}. {plan.version}, {plan.subjectCount} materias
                {plan.prerequisitesKnown ? '' : ', sin correlativas publicadas'}.
                {plan.sourceUrl && plan.readOn ? (
                  <>
                    {' '}
                    <a href={plan.sourceUrl} rel="noopener">
                      Plan oficial
                    </a>
                    , leído el {readOn.format(new Date(`${plan.readOn}T12:00:00`))}.
                  </>
                ) : null}
              </p>
            </li>
          ))}
          <li>
            <h3>¿Falta la tuya?</h3>
            <p>
              Cargala a mano o{' '}
              <a href={landingLinks.whatsapp} rel="noopener">
                pasanos el plan
              </a>
              .
            </p>
          </li>
        </ul>
        <div className="lp-faq">
          {FAQ.map(({ q, a }) => (
            <details key={q}>
              <summary>
                {q}
                <Plus aria-hidden="true" />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}
