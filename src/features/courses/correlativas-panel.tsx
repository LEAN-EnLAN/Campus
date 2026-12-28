import { Link } from '@tanstack/react-router'
import { ArrowRight, ChevronRight, CircleCheck, CircleDashed } from 'lucide-react'
import type { ReactNode } from 'react'

import { AcademicStatus } from '@/components/academic-status'
import { entryValueOf } from '@/domain/progress-entry'
import { requirementGroups } from '@/domain/requirements'
import type { RequirementItem, SubjectView } from '@/domain/types'

function Row({
  item,
  subjectById,
}: {
  item: RequirementItem
  subjectById: ReadonlyMap<string, SubjectView>
}) {
  const required = subjectById.get(item.curriculumSubjectId)
  return (
    <li className="course-row">
      {item.met ? (
        <CircleCheck aria-hidden="true" className="text-success-ink size-4 shrink-0" />
      ) : (
        <CircleDashed aria-hidden="true" className="text-ink-faint size-4 shrink-0" />
      )}
      <span className="min-w-0 flex-1">
        <Link
          to="/courses/$courseId"
          params={{ courseId: item.curriculumSubjectId }}
          className="course-row-link"
        >
          {item.name}
        </Link>
        {item.met ? null : (
          <span className="course-row-note is-missing">Te falta {item.needs}la</span>
        )}
      </span>
      {item.met || !required ? null : (
        <AcademicStatus status={required.status} className="text-ink-muted shrink-0" />
      )}
    </li>
  )
}

/** What is missing, in sight. What is done, one line that opens. */
function Group({
  id,
  title,
  items,
  subjectById,
}: {
  id: string
  title: string
  items: RequirementItem[]
  subjectById: ReadonlyMap<string, SubjectView>
}) {
  if (items.length === 0) return null
  const met = items.filter((i) => i.met)
  const missing = items.filter((i) => !i.met)
  return (
    <div className="course-corr-group">
      <h3 id={id} className="course-subhead">
        {title}
        <span className="course-subhead-count">
          {met.length}/{items.length}
        </span>
      </h3>
      {missing.length > 0 ? (
        <ul aria-labelledby={id} className="course-rows">
          {missing.map((item) => (
            <Row key={item.curriculumSubjectId} item={item} subjectById={subjectById} />
          ))}
        </ul>
      ) : null}
      {met.length > 0 ? (
        <Fold label={met.length === 1 ? '1 cumplida' : `${met.length} cumplidas`}>
          <ul className="course-rows">
            {met.map((item) => (
              <Row key={item.curriculumSubjectId} item={item} subjectById={subjectById} />
            ))}
          </ul>
        </Fold>
      ) : null}
    </div>
  )
}

function Fold({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="course-done">
      <summary>
        <ChevronRight aria-hidden="true" className="course-done-chevron size-4" />
        {label}
      </summary>
      {children}
    </details>
  )
}

/**
 * "Correlativas", by what each one is FOR: cursar the subject, or rendir its final. Once
 * it is being taken, what it asked for to be taken is history and is not shown, unless
 * something there is still missing.
 */
export function CorrelativasPanel({
  subject,
  subjectById,
}: {
  subject: SubjectView
  subjectById: ReadonlyMap<string, SubjectView>
}) {
  const groups = requirementGroups(subject)
  const taken = entryValueOf(subject.status) !== null
  const cursar =
    taken && groups.rendir.length > 0 ? groups.cursar.filter((i) => !i.met) : groups.cursar
  return (
    <div className="course-corr-grid">
      <Group
        id="correlativas-cursar"
        title="Para cursar"
        items={cursar}
        subjectById={subjectById}
      />
      <Group
        id="correlativas-rendir"
        title="Para rendir el final"
        items={groups.rendir}
        subjectById={subjectById}
      />
    </div>
  )
}

const FIRST_UNLOCKS = 5

function UnlockRows({ unlocks }: { unlocks: readonly SubjectView[] }) {
  return unlocks.map((target) => (
    <li key={target.id}>
      <Link
        to="/courses/$courseId"
        params={{ courseId: target.id }}
        className="course-row course-row-action group"
      >
        <span className="min-w-0 flex-1">
          <span className="course-row-link">{target.name}</span>
          <span className="course-row-note">{target.yearLevel}° año</span>
        </span>
        <ArrowRight
          aria-hidden="true"
          className="text-ink-faint size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
        />
      </Link>
    </li>
  ))
}

/** "Habilita": the subjects that list this one as a correlativa, as links. */
export function UnlocksList({ unlocks }: { unlocks: readonly SubjectView[] }) {
  const more = unlocks.slice(FIRST_UNLOCKS)
  return (
    <>
      <ul aria-labelledby="habilita" className="course-rows">
        <UnlockRows unlocks={unlocks.slice(0, FIRST_UNLOCKS)} />
      </ul>
      {more.length > 0 ? (
        <Fold label={`${more.length} más`}>
          <ul className="course-rows">
            <UnlockRows unlocks={more} />
          </ul>
        </Fold>
      ) : null}
    </>
  )
}

/**
 * What to say when a subject has no requirements to list.
 *
 * Silence would read as "nothing blocks you", and for a plan whose correlativas
 * we never had that is a claim Campus cannot make. A subject the student typed
 * in is a different case again: nobody published anything, and we do not guess.
 */
export function correlativasNote(subject: SubjectView, prerequisitesKnown: boolean): string {
  if (subject.manual) {
    return 'La cargaste a mano: no sabemos sus correlativas.'
  }
  return prerequisitesKnown ? 'No te falta ninguna.' : 'Tu facultad todavía no las publicó.'
}
