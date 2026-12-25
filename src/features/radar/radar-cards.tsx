import { Link } from '@tanstack/react-router'
import {
  AlarmClock,
  ArrowRight,
  CircleCheck,
  GraduationCap,
  Layers,
  LockOpen,
  Rocket,
  type LucideIcon,
} from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'

import type { RadarInsight, RadarInsightKind, RadarTarget } from '@/domain/radar'

export type AgendaSection = Extract<RadarTarget, { kind: 'agenda' }>['section']

export interface RadarNavigation {
  /** Scroll to a list on Hoy and move focus there. */
  onAgenda: (section: AgendaSection) => void
  /** Open the capture form. */
  onCapture: () => void
}

/** The one action a card offers, as a link when it leaves Hoy and a button when it stays. */
function TargetAction({
  target,
  className,
  children,
  nav,
}: {
  target: RadarTarget
  className: string
  children: ReactNode
  nav: RadarNavigation
}) {
  switch (target.kind) {
    case 'subject':
      return (
        <Link
          to="/courses/$courseId"
          params={{ courseId: target.subjectId }}
          className={className}
        >
          {children}
        </Link>
      )
    case 'calendar':
      return (
        <Link to="/calendar" className={className}>
          {children}
        </Link>
      )
    case 'pending-finals':
      return (
        <Link to="/finales" className={className}>
          {children}
        </Link>
      )
    case 'agenda':
      return (
        <button
          type="button"
          className={className}
          onClick={() => nav.onAgenda(target.section)}
        >
          {children}
        </button>
      )
    case 'capture':
      return (
        <button type="button" className={className} onClick={nav.onCapture}>
          {children}
        </button>
      )
  }
}

const ICON: Record<Exclude<RadarInsightKind, 'next-up'>, LucideIcon> = {
  'due-now': AlarmClock,
  'get-ahead': Rocket,
  'final-to-book': GraduationCap,
  'unlock-soon': LockOpen,
  'heavy-week': Layers,
  'all-clear': CircleCheck,
}

/** Every card but the hero: one idea, one line of why, one action. */
export function RadarCards({
  insights,
  nav,
}: {
  insights: readonly RadarInsight[]
  nav: RadarNavigation
}) {
  const cards = insights.filter(
    (insight): insight is RadarInsight & { kind: Exclude<RadarInsightKind, 'next-up'> } =>
      insight.kind !== 'next-up',
  )
  if (cards.length === 0) return null
  return (
    <section aria-label="Radar" className="radar-grid">
      {cards.map((insight, index) => {
        const Icon = ICON[insight.kind]
        return (
          <article
            key={insight.id}
            className="radar-card"
            style={{ '--radar-i': index } as CSSProperties}
          >
            <span className="radar-card-chip">
              <Icon aria-hidden="true" className="size-[18px]" />
            </span>
            <h3 className="radar-card-title">{insight.title}</h3>
            <p className="radar-card-reason">{insight.reason}</p>
            <TargetAction target={insight.target} className="radar-card-action" nav={nav}>
              {insight.actionLabel}
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </TargetAction>
          </article>
        )
      })}
    </section>
  )
}
