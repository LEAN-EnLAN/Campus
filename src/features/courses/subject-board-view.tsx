import { useMemo } from 'react'

import { StatusGlyph, statusLabel } from '@/components/academic-status'
import { useToast } from '@/components/toast'
import { KanbanBoard, type KanbanColumn } from '@/components/ui/kanban-board'
import { orderConflictOf } from '@/domain/consistency'
import { isFinalBlocked, missingSummary } from '@/domain/requirements'
import type { SubjectView } from '@/domain/types'
import { OrderConflictNote } from '@/features/academic/order-conflict-note'
import { useAcademicPlan } from '@/features/academic/queries'
import { useChangeStatus } from '@/features/academic/use-change-status'
import { cn } from '@/lib/utils'

import { buildSubjectBoard, statusForColumn, type BoardColumnId } from './subject-board'

const TERM_LABEL: Record<SubjectView['term'], string> = {
  anual: 'Anual',
  '1c': '1° cuatr.',
  '2c': '2° cuatr.',
}

/** One materia of the board: what `SubjectRow` says, in the width of a column. */
function SubjectCard({ subject }: { subject: SubjectView }) {
  const conflict = orderConflictOf(subject)
  // Only a cursada the plan says is not open yet. An unmet `to_pass` is about the
  // final and has its own tag below.
  const missing =
    subject.status === 'in_progress' &&
    subject.missingRequirements.some((m) => m.kind === 'to_take')
      ? missingSummary(subject)
      : null

  const isMuted = subject.status === 'passed' || subject.status === 'equivalent'

  return (
    <div className="flex gap-3">
      <StatusGlyph status={subject.status} className="mt-0.5" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={cn(
            'text-sm font-medium break-words',
            isMuted ? 'text-ink-muted' : 'text-ink',
          )}
        >
          {subject.name}
        </span>
        <span className="text-ink-muted text-xs" data-numeric>
          {subject.yearLevel}° año · {TERM_LABEL[subject.term]}
          {subject.grade !== null ? ` · Nota ${subject.grade}` : null}
        </span>

        {/*
          Shown, never enforced. Our correlativa data can be incomplete — the plan
          distinguishes "no las tenemos" from "no tiene" — so a subject we believe
          is bloqueada may be one the student is legitimately cursando. The card
          says what we know and lets them move it anyway. A card the student put
          in Aprobada/Final pendiente against the plan carries the same quiet note
          as the subject page (its dismiss control lives there: a card is itself a
          button, and a button inside a button is not accessible).
        */}
        {conflict ? (
          <OrderConflictNote subject={subject} className="px-2 py-1 text-xs" />
        ) : missing ? (
          <span className="text-ink-muted text-xs">
            {statusLabel(subject.status)} · {missing}
          </span>
        ) : null}
        {isFinalBlocked(subject) ? (
          <span className="text-ink-muted text-xs">final bloqueado</span>
        ) : null}
      </div>
    </div>
  )
}

function emptyColumn(id: BoardColumnId, prerequisitesKnown: boolean): string {
  switch (id) {
    case 'disponibles':
      return prerequisitesKnown
        ? 'Nada habilitado por ahora.'
        : 'Sin las correlatividades no sabemos cuáles.'
    case 'cursando':
      return 'No estás cursando ninguna.'
    case 'final_pendiente':
      return 'No tenés finales pendientes.'
    case 'aprobadas':
      return 'Todavía no aprobaste ninguna.'
  }
}

export function SubjectBoardView({
  subjects,
  searching = false,
}: {
  subjects?: readonly SubjectView[]
  /** `subjects` is what a search left: an empty column says nothing about the career. */
  searching?: boolean
}) {
  const plan = useAcademicPlan()
  const { change } = useChangeStatus()
  const toast = useToast()

  const boardSubjects = subjects ?? plan.views
  const board = useMemo(() => buildSubjectBoard(boardSubjects), [boardSubjects])

  const columns: KanbanColumn<SubjectView>[] = board.columns.map((column) => ({
    id: column.id,
    name: column.name,
    count: column.subjects.length,
    cards: column.subjects,
    empty: searching
      ? 'Ninguna se llama así.'
      : emptyColumn(column.id, plan.prerequisitesKnown),
  }))

  return (
    <div className="flex flex-col gap-3">
      <KanbanBoard
        columns={columns}
        label="Materias por estado"
        renderCard={(subject) => <SubjectCard subject={subject} />}
        onMove={({ cardId, from, to }) => {
          // Reordering inside a column is not persisted anywhere — the order is
          // the plan's, not the student's — so a same-column move would write
          // the status it already has, for nothing.
          if (from === to) return
          const subject = plan.subjectById.get(cardId)
          if (!subject) return
          change(subject, statusForColumn(to as BoardColumnId)).catch(() =>
            toast.show({ tone: 'error', message: 'No pudimos guardarlo. Probá de nuevo.' }),
          )
        }}
      />

      {board.offBoard.length > 0 ? (
        <p className="text-ink-muted text-xs">{board.offBoard.length} más en la lista</p>
      ) : null}
    </div>
  )
}
