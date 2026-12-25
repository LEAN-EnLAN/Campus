import { Link } from '@tanstack/react-router'
import { ExternalLink } from 'lucide-react'

import { buttonVariants } from '@/components/ui/button'
import { useAcademicPlan } from '@/features/academic/queries'

import { SettingsGroup, SettingsRow } from './settings-ui'

/** Ajustes → Carrera: the active plan, its official source, and the way to change it. */
export function CareerSection() {
  const plan = useAcademicPlan()
  const curriculum = plan.curriculum
  const name = curriculum?.version ?? curriculum?.name ?? plan.context?.unmappedLabel
  const readOn = curriculum?.sourceFetchedAt
    ? new Date(curriculum.sourceFetchedAt).toLocaleDateString('es-AR')
    : null

  return (
    <SettingsGroup>
      {plan.programName ? (
        <SettingsRow label="Carrera">
          <p className="settings-value">{plan.programName}</p>
        </SettingsRow>
      ) : null}
      {name ? (
        <SettingsRow label="Plan">
          <p className="settings-value" title={curriculum?.name}>
            {name}
          </p>
        </SettingsRow>
      ) : null}
      {curriculum?.sourceUrl ? (
        <SettingsRow label="Fuente">
          <a
            className="settings-link"
            href={curriculum.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Documento oficial{readOn ? `, ${readOn}` : ''}
            <ExternalLink aria-hidden="true" />
            <span className="sr-only">(se abre en otra pestaña)</span>
          </a>
        </SettingsRow>
      ) : null}
      <SettingsRow label={plan.hasContext ? 'Otra carrera' : 'Tu carrera'}>
        <Link
          to="/onboarding"
          search={{ from: 'settings' }}
          className={buttonVariants({ variant: 'secondary' })}
        >
          {plan.hasContext ? 'Cambiar' : 'Elegir'}
        </Link>
      </SettingsRow>
    </SettingsGroup>
  )
}
