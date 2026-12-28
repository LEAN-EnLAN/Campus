import type { QuickCaptureValues } from '@/components/quick-capture'
import { parseCapture, type Capture } from '@/domain/capture-intake'
import { localDay } from '@/domain/search'
import type { SubjectView } from '@/domain/types'

import { combineDue, parseDateInput, parseTimeInput } from './date-input'

/** A sentence as the date Campus would save: the same reading in ⌘K and on Hoy. */
export function heardItem(
  text: string,
  now: Date,
  subjects: readonly SubjectView[],
): { heard: Capture<SubjectView>; values: QuickCaptureValues } {
  const heard = parseCapture(text, localDay(now.toISOString()), subjects)
  const day = heard.day?.split('-').reverse().join('/') ?? ''
  return {
    heard,
    values: {
      title: heard.title || text,
      kind: heard.kind ?? 'assignment',
      curriculumSubjectId: heard.subject?.id ?? null,
      dueAt: combineDue(parseDateInput(day), parseTimeInput(heard.time ?? '')),
    },
  }
}
