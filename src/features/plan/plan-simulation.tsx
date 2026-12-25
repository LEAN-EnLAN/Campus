import { Undo2 } from 'lucide-react'
import { useEffect, useRef } from 'react'

import { GlassFill } from '@/components/glass/glass'
import { Button } from '@/components/ui/button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { filterByTerm, TERM_LABEL, termsInPlan, type TermFilter } from '@/domain/simulation'
import type { SubjectView } from '@/domain/types'

import type { usePlanSimulation } from './use-plan-simulation'

const names = (subjects: readonly SubjectView[]) => subjects.map((s) => s.name).join(', ')

/**
 * "¿Qué curso el cuatri que viene?" is played on the tree itself: a tap imagines a
 * subject further along and what it opens lights up. This is the score, floating at the
 * foot of the window. Nothing here is saved.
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
  const cursar = filterByTerm(diff.cursar, term)
  const rendir = filterByTerm(diff.rendir, term)
  const terms = termsInPlan(views)

  return (
    <section className="tree-bar glass" aria-labelledby="simulacion">
      <GlassFill />
      <h2 id="simulacion" ref={ref} tabIndex={-1}>
        Simulación<span className="sr-only">: nada se guarda</span>
      </h2>
      <p aria-live="polite">
        {changes.length === 0 ? (
          'Tocá lo que vas a meter'
        ) : (
          <>
            <strong key={cursar.length}>{cursar.length}</strong> para cursar
            <span className="sr-only">: {names(cursar)}.</span>
            {rendir.length > 0 ? (
              <>
                {' · '}
                <strong key={rendir.length}>{rendir.length}</strong> para rendir
                <span className="sr-only">: {names(rendir)}.</span>
              </>
            ) : null}
          </>
        )}
      </p>
      {terms.length > 1 && diff.cursar.length > 0 ? (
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
    </section>
  )
}
