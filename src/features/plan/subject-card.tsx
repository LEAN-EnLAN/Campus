import { Link } from '@tanstack/react-router'
import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'

import { StatusGlyph, statusLabel } from '@/components/academic-status'
import { GlassFill } from '@/components/glass/glass'
import { Button, buttonVariants } from '@/components/ui/button'
import type { RequirementItem, SubjectView } from '@/domain/types'
import { SubjectStatusControl } from '@/features/academic/subject-status-control'

const LEVEL = { aprobar: 'aprobada', cursar: 'regularizada' } as const

const same = (a: readonly RequirementItem[], b: readonly RequirementItem[]) =>
  a.length === b.length &&
  a.every((x) =>
    b.some((y) => x.curriculumSubjectId === y.curriculumSubjectId && x.needs === y.needs),
  )

/** One subject of the tree: where it stands, what it asks for, what it opens. */
export function SubjectCard({
  subject,
  subjectById,
  prerequisitesKnown,
  onPick,
  onClose,
}: {
  subject: SubjectView
  subjectById: ReadonlyMap<string, SubjectView>
  prerequisitesKnown: boolean
  onPick: (id: string) => void
  onClose: () => void
}) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) closeRef.current()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  const toTake = subject.requirements.filter((r) => r.kind === 'to_take')
  const toPass = subject.requirements.filter((r) => r.kind === 'to_pass')
  const asks = same(toTake, toPass)
    ? [{ title: 'Pide', items: toTake }]
    : [
        { title: 'Para cursarla', items: toTake },
        { title: 'Para rendirla', items: toPass },
      ]
  const row = (id: string, name: string, note?: string) => {
    const other = subjectById.get(id)
    return (
      <button type="button" onClick={() => onPick(id)}>
        {other ? <StatusGlyph status={other.status} /> : null}
        <span>{name}</span>
        {other ? <span className="sr-only">, {statusLabel(other.status)}</span> : null}
        {note ? <small>{note}</small> : null}
      </button>
    )
  }

  return (
    <aside className="peek glass" aria-label={subject.name}>
      <GlassFill />
      <header>
        <h3>{subject.name}</h3>
        <Button variant="ghost" size="icon-touch" aria-label="Cerrar" onClick={onClose}>
          <X aria-hidden="true" />
        </Button>
      </header>
      {/* Another subject, the same card: only what it says changes. */}
      <div key={subject.id} className="peek-body">
        <SubjectStatusControl variant="pill" subject={subject} />
        {prerequisitesKnown ? (
          <>
            {asks.map(({ title, items }) =>
              items.length > 0 ? (
                <section key={title}>
                  <h4>{title}</h4>
                  <ul>
                    {items.map((r) => (
                      <li key={`${r.curriculumSubjectId}-${r.needs}`}>
                        {row(r.curriculumSubjectId, r.name, r.met ? undefined : LEVEL[r.needs])}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null,
            )}
            {subject.unlocks.length > 0 ? (
              <section>
                <h4>Abre</h4>
                <ul>
                  {subject.unlocks.map((id) => (
                    <li key={id}>{row(id, subjectById.get(id)?.name ?? '')}</li>
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        ) : null}
        <Link
          to="/courses/$courseId"
          params={{ courseId: subject.id }}
          className={buttonVariants({ variant: 'secondary' })}
        >
          Abrir la materia
        </Link>
      </div>
    </aside>
  )
}
