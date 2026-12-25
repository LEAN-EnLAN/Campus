import { manualProblem } from '@/domain/manual-subjects'
import { materialFileProblem } from '@/domain/material-file'
import type { ManualSubject, StoredSubjectStatus, UserSubjectState } from '@/domain/types'

import {
  backendError,
  type AddManualSubjectInput,
  type CreateItemInput,
  type CreateResourceInput,
  type SaveContextInput,
  type SetSubjectStatusInput,
  type UpdateItemPatch,
} from './types'

/**
 * The rules both adapters apply, written once.
 *
 * LocalBackend and the Supabase adapter used to each carry their own copy and
 * disagreed: one trimmed titles, the other did not; one cleared a grade, the
 * other could not; only one stamped `completedAt`. Anything that decides what is
 * STORED lives here, so a student who moves between a vault and the cloud is
 * told the same thing about their own data.
 */

const EARNED: ReadonlySet<StoredSubjectStatus> = new Set(['passed', 'equivalent'])

/** `YYYY-MM-DD` in the student's own calendar, not UTC's. */
export function localDateString(now: Date): string {
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${mm}-${dd}`
}

/** Passed and equivalent are completed today; every other status is not completed. */
export function completedAtFor(status: StoredSubjectStatus, now: Date): string | null {
  return EARNED.has(status) ? localDateString(now) : null
}

/**
 * What a change says about the cursada itself: when it was, and its aplazos.
 *
 * An absent key keeps what is stored. Taking the subject again starts from
 * nothing: the old year and the old aplazos belong to the cursada that was lost.
 */
export function cursadaChange(
  input: SetSubjectStatusInput,
): Pick<SetSubjectStatusInput, 'startedAt' | 'failedFinals'> {
  if (input.status === 'in_progress') {
    return { startedAt: input.startedAt ?? null, failedFinals: input.failedFinals ?? 0 }
  }
  return {
    ...(input.startedAt === undefined ? {} : { startedAt: input.startedAt }),
    ...(input.failedFinals === undefined ? {} : { failedFinals: input.failedFinals }),
  }
}

/**
 * The next stored row for a subject.
 *
 * `grade: undefined` keeps the grade already there; `grade: null` clears it.
 * Notes are never touched by a status change; see `cursadaChange` for the rest.
 */
export function nextSubjectState(
  previous: UserSubjectState | undefined,
  input: SetSubjectStatusInput & { status: StoredSubjectStatus },
  now: Date,
): UserSubjectState {
  const { startedAt = previous?.startedAt ?? null, failedFinals = previous?.failedFinals } =
    cursadaChange(input)
  return {
    curriculumSubjectId: input.curriculumSubjectId,
    status: input.status,
    grade: input.grade === undefined ? (previous?.grade ?? null) : input.grade,
    startedAt,
    // Written only once there is one, so untouched files stay as they were.
    ...(failedFinals ? { failedFinals } : {}),
    completedAt: completedAtFor(input.status, now),
    notes: previous?.notes ?? null,
  }
}

const blankToNull = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

export function normalizeItemInput(input: CreateItemInput) {
  return {
    title: input.title.trim(),
    kind: input.kind,
    curriculumSubjectId: input.curriculumSubjectId,
    dueAt: input.dueAt,
    notes: blankToNull(input.notes),
  }
}

/**
 * The same rules as `normalizeItemInput`, for an edit: only the keys present
 * survive, and a title can be changed but never emptied.
 */
export function normalizeItemPatch(patch: UpdateItemPatch): UpdateItemPatch {
  const clean: UpdateItemPatch = {}
  if (patch.title !== undefined) {
    const title = patch.title.trim()
    if (!title)
      backendError('No pudimos guardar los cambios', 'el título no puede quedar vacío')
    clean.title = title
  }
  if (patch.kind !== undefined) clean.kind = patch.kind
  if (patch.curriculumSubjectId !== undefined)
    clean.curriculumSubjectId = patch.curriculumSubjectId
  if (patch.startsAt !== undefined) clean.startsAt = patch.startsAt
  if (patch.dueAt !== undefined) clean.dueAt = patch.dueAt
  if (patch.notes !== undefined) clean.notes = blankToNull(patch.notes)
  if (patch.status !== undefined) clean.status = patch.status
  return clean
}

/** A link keeps only its url, a note only its body — whatever the caller also sent. */
export function normalizeResourceInput(input: CreateResourceInput) {
  if (input.kind === 'file') {
    const problem = materialFileProblem(input.file)
    if (problem) backendError('No pudimos subir el archivo', problem)
  }
  return {
    title: input.title.trim(),
    kind: input.kind,
    curriculumSubjectId: input.curriculumSubjectId,
    url: input.kind === 'link' ? blankToNull(input.url) : null,
    body: input.kind === 'note' ? input.body : null,
  }
}

export function normalizeContextInput(input: SaveContextInput): SaveContextInput {
  return { ...input, unmappedLabel: blankToNull(input.unmappedLabel) }
}

/** Trims the name and refuses what cannot be stored, in a sentence the student can act on. */
export function normalizeManualSubjectInput(
  input: AddManualSubjectInput,
): AddManualSubjectInput {
  const problem = manualProblem(input)
  if (problem) backendError('No pudimos guardar la materia', problem)
  return { name: input.name.trim(), yearLevel: input.yearLevel, term: input.term }
}

/**
 * A manual subject's next status and grade. Same rule as a catalog row:
 * `grade: undefined` keeps the grade, `grade: null` clears it.
 */
export function nextManualStatus(
  previous: { grade: number | null },
  input: SetSubjectStatusInput,
): { status: StoredSubjectStatus | null; grade: number | null } {
  return {
    status: input.status,
    grade: input.grade === undefined ? previous.grade : input.grade,
  }
}

/** A bulk write is one file or one table, never both. */
export function assertUniformBatch(inputs: readonly SetSubjectStatusInput[]): boolean {
  const manual = inputs.filter((i) => i.manual === true).length
  if (manual !== 0 && manual !== inputs.length) {
    backendError(
      'No pudimos guardar tu avance',
      'no se pueden mezclar materias del plan y materias cargadas a mano en una misma carga',
    )
  }
  return manual > 0
}

/**
 * The whole next list of stored states after a batch of changes.
 *
 * `null` removes the row: `available` and `pending` are derived from the
 * prerequisite graph, so a cleared subject must be ABSENT, never a placeholder.
 * Shared by LocalBackend (what gets written) and the screens (what is shown
 * while the write is in flight), so both can never disagree about the result.
 */
export function applyStatusBatch(
  states: readonly UserSubjectState[],
  inputs: readonly SetSubjectStatusInput[],
  now: Date,
): UserSubjectState[] {
  const next = new Map(states.map((s) => [s.curriculumSubjectId, s]))
  for (const input of inputs) {
    if (input.status === null) {
      next.delete(input.curriculumSubjectId)
      continue
    }
    next.set(
      input.curriculumSubjectId,
      nextSubjectState(
        next.get(input.curriculumSubjectId),
        { ...input, status: input.status },
        now,
      ),
    )
  }
  return [...next.values()]
}

/** Ids in a batch that name no manual subject. */
export function unknownManualIds(
  subjects: readonly ManualSubject[],
  inputs: readonly SetSubjectStatusInput[],
): string[] {
  const known = new Set(subjects.map((s) => s.id))
  return inputs.map((i) => i.curriculumSubjectId).filter((id) => !known.has(id))
}

/** The manual subjects after a batch. Unknown ids are skipped; see `unknownManualIds`. */
export function applyManualBatch(
  subjects: readonly ManualSubject[],
  inputs: readonly SetSubjectStatusInput[],
): ManualSubject[] {
  const byId = new Map(subjects.map((s) => [s.id, s]))
  for (const input of inputs) {
    const current = byId.get(input.curriculumSubjectId)
    if (current) byId.set(current.id, { ...current, ...nextManualStatus(current, input) })
  }
  return subjects.map((s) => byId.get(s.id) ?? s)
}
