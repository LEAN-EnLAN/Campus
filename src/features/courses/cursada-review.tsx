import { useEffect, useRef, useState } from 'react'

import { useToast } from '@/components/toast'
import { Button } from '@/components/ui/button'
import { cursadaKey, cursadaToConfirm } from '@/domain/course-summary'
import type { StoredSubjectStatus, SubjectView } from '@/domain/types'
import { useDismissedNotes } from '@/features/academic/dismissed-notes'
import { useChangeStatus } from '@/features/academic/use-change-status'

/**
 * A status is changed a couple of times a year, and nobody remembers to. So when a
 * cursada may be over, Campus asks, and one tap answers. It never answers by itself.
 */
export function useCursadaReview(subjects: readonly SubjectView[]) {
  const [now] = useState(() => new Date())
  const { isDismissed, dismiss } = useDismissedNotes()
  const { change, offerUndo, isPending } = useChangeStatus()
  const toast = useToast()

  const asked = subjects.flatMap((subject) => {
    const period = cursadaToConfirm(subject, now)
    if (!period) return []
    const key = cursadaKey(subject.id, period)
    return isDismissed(key) ? [] : [{ subject, key }]
  })

  async function answer(subject: SubjectView, status: StoredSubjectStatus, label: string) {
    try {
      await change(subject, status)
      offerUndo(subject, `${subject.name}: ${label}`)
    } catch (cause) {
      toast.show({
        tone: 'error',
        message: cause instanceof Error ? cause.message : 'No se pudo guardar el estado.',
      })
    }
  }
  return { asked, dismiss, answer, saving: isPending }
}

type Review = ReturnType<typeof useCursadaReview>

function Answers({
  subject,
  askedKey,
  review,
}: {
  subject: SubjectView
  askedKey: string
  review: Review
}) {
  return (
    <span className="cursada-answers">
      <Button
        size="sm"
        disabled={review.saving}
        aria-label={`${subject.name}: regularizada`}
        onClick={() => void review.answer(subject, 'regularized', 'regularizada')}
      >
        Regularizada
      </Button>
      <Button
        size="sm"
        disabled={review.saving}
        aria-label={`${subject.name}: aprobada`}
        onClick={() => void review.answer(subject, 'passed', 'aprobada')}
      >
        Aprobada
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`${subject.name}: la sigo cursando`}
        onClick={() => review.dismiss(askedKey)}
      >
        La sigo
      </Button>
    </span>
  )
}

/** On the page of one materia. */
export function CursadaQuestion({ subject }: { subject: SubjectView }) {
  const review = useCursadaReview([subject])
  const one = review.asked[0]
  if (!one) return null
  return (
    <div className="cursada-question">
      <span>¿Terminaste de cursarla?</span>
      <Answers subject={subject} askedKey={one.key} review={review} />
    </div>
  )
}

/** On the list: the whole term in one go, over the page and only when it is wanted. */
export function CursadaReview({ subjects }: { subjects: readonly SubjectView[] }) {
  const review = useCursadaReview(subjects)
  const panel = useRef<HTMLDetailsElement>(null)
  const [open, setOpen] = useState(false)

  // It floats, so it goes the way of everything that floats: Escape, or a tap outside.
  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !panel.current?.contains(event.target)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      setOpen(false)
      panel.current?.querySelector('summary')?.focus()
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (review.asked.length === 0) return null
  return (
    <details
      ref={panel}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="cursada-review"
    >
      <summary className="btn-quiet">
        ¿Terminó la cursada?
        <span className="blue-count">{review.asked.length}</span>
      </summary>
      <ul>
        {review.asked.map(({ subject, key }) => (
          <li key={key}>
            <span>{subject.name}</span>
            <Answers subject={subject} askedKey={key} review={review} />
          </li>
        ))}
      </ul>
    </details>
  )
}
