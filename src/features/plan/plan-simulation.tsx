import { GraduationCap, Lock, Undo2, Unlock } from 'lucide-react'
import { Fragment, useEffect, useRef } from 'react'

import { GlassFill } from '@/components/glass/glass'
import { Button } from '@/components/ui/button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { filterByTerm, TERM_LABEL, termsInPlan, type TermFilter } from '@/domain/simulation'
import type { SubjectView } from '@/domain/types'

import type { usePlanSimulation } from './use-plan-simulation'

const OUTCOMES = [
  {
    key: 'cursar',
    says: 'para cursar',
    one: 'para cursar',
    title: 'La podrías cursar',
    icon: Unlock,
  },
  {
    key: 'rendir',
    says: 'para rendir',
    one: 'para rendir',
    title: 'Podrías rendir el final',
    icon: GraduationCap,
  },
  {
    key: 'closes',
    says: 'se cierran',
    one: 'se cierra',
    title: 'No la podrías cursar',
    icon: Lock,
  },
] as const

const names = (subjects: readonly SubjectView[]) => subjects.map((s) => s.name).join(', ')

/**
 * "¿Qué curso el cuatri que viene?" is played on the tree itself: a tap imagines a
 * subject further along and what it opens lights up. This is the score, floating at the
 * foot of the window, with the names of what opens and what closes. Nothing is saved.
 */
export function SimulationBar({
  views,
  simulation,
  term,
  onTerm,
  onExit,
}: {
  views: readonly SubjectView[]
  simulation: ReturnType<typeof usePlanSimulation>
  term: TermFilter
  onTerm: (term: TermFilter) => void
  onExit: () => void
}) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [])

  const { diff, changes } = simulation
  const terms = termsInPlan(views)
  const outcomes = OUTCOMES.map((one) => ({
    ...one,
    subjects: filterByTerm(diff[one.key], term),
  })).filter((one) => one.subjects.length > 0)

  return (
    <section className="tree-bar glass" aria-labelledby="simulacion">
      <GlassFill />
      <h2 id="simulacion" ref={ref} tabIndex={-1}>
        Simulación<span className="sr-only">: nada se guarda</span>
      </h2>
      <p aria-live="polite">
        {outcomes.length === 0
          ? changes.length === 0
            ? 'Tocá lo que vas a meter'
            : 'No cambia nada más'
          : outcomes.map(({ key, says, one, subjects }, i) => (
              <Fragment key={key}>
                {i > 0 ? ' · ' : null}
                <strong key={subjects.length} data-outcome={key}>
                  {subjects.length}
                </strong>{' '}
                {subjects.length === 1 ? one : says}
                <span className="sr-only">: {names(subjects)}.</span>
              </Fragment>
            ))}
      </p>
      {terms.length > 1 && diff.cursar.length + diff.closes.length > 0 ? (
        <SegmentedControl
          label="Cuatrimestre"
          options={(['all', ...terms] as const).map((value) => ({
            value,
            label: value === 'all' ? 'Todo' : TERM_LABEL[value],
          }))}
          value={term}
          onChange={onTerm}
        />
      ) : null}
      {changes.length > 0 ? (
        <Button
          variant="ghost"
          size="icon-touch"
          aria-label="Deshacer los cambios"
          title="Deshacer"
          onClick={simulation.reset}
        >
          <Undo2 aria-hidden="true" />
        </Button>
      ) : null}
      <Button variant="primary" onClick={onExit}>
        Salir
      </Button>
      {outcomes.length > 0 ? (
        <ul className="tree-bar-names">
          {outcomes.flatMap(({ key, icon: Icon, title, subjects }) =>
            subjects.map((subject) => (
              <li key={key + subject.id}>
                <button
                  type="button"
                  title={title}
                  data-outcome={key}
                  onClick={() => showInTree(subject.id)}
                >
                  <Icon aria-hidden="true" />
                  {subject.name}
                </button>
              </li>
            )),
          )}
        </ul>
      ) : null}
    </section>
  )
}

/** The tree is taller than the window, and on a phone much taller. */
function showInTree(id: string) {
  const node = document.querySelector<HTMLElement>(`[data-subject="${CSS.escape(id)}"]`)
  node?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  node?.focus({ preventScroll: true })
}
