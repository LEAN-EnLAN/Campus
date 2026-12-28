import type {
  AcademicContext,
  AcademicItem,
  AcademicItemKind,
  AcademicItemStatus,
  AcademicUnit,
  Curriculum,
  CurriculumSubject,
  Institution,
  ManualSubject,
  PrerequisiteEdge,
  Program,
  Resource,
  ResourceKind,
  StoredSubjectStatus,
  Term,
  UserSubjectState,
} from '@/domain/types'
import type { StudyData } from '@/domain/study-data'
import type { EventName } from '@/lib/telemetry/track'

/**
 * The one seam between the app and wherever its data actually lives.
 *
 * See `docs/adr/ADR-local-first-backend.md`. The shape is deliberately not a
 * generic repository: it is exactly the use cases the existing
 * hooks already had, so there is nothing to misuse and nothing dead to maintain.
 * A method with no caller does not get written.
 *
 * Implementations must be behaviourally equivalent — same inputs, same domain
 * types out, same errors in Spanish. That equivalence is what
 * `tests/backends/conformance` exists to hold.
 */
export interface CampusBackend {
  /** Which runtime this backend serves. Diagnostics only — never branch UI on it. */
  readonly kind: 'local' | 'cloud'

  /**
   * Curated academic reference data: institutions through curricula.
   * Read-only in every mode; the student never authors it.
   */
  catalog: {
    institutions(): Promise<Institution[]>
    academicUnits(institutionId: string): Promise<AcademicUnit[]>
    programs(academicUnitId: string): Promise<Program[]>
    curricula(programId: string): Promise<Curriculum[]>
    curriculumBundle(curriculumId: string): Promise<CurriculumBundle>
  }

  /** The student's own academic state. */
  academic: {
    context(): Promise<AcademicContext | null>
    saveContext(input: SaveContextInput): Promise<AcademicContext>
    subjectStates(): Promise<UserSubjectState[]>
    setSubjectStatus(input: SetSubjectStatusInput): Promise<void>
    /**
     * Many statuses in ONE write ("Aprobé todo 2° año"), so a year is either
     * entirely saved or not at all. A batch is all catalog or all manual.
     */
    setSubjectStatuses(inputs: SetSubjectStatusInput[]): Promise<void>
    /** Subjects the student typed in because their carrera is not in the catalog. */
    manualSubjects(): Promise<ManualSubject[]>
    addManualSubject(input: AddManualSubjectInput): Promise<ManualSubject>
    /** Quiet about a subject that is already gone. Entregas and material it had are kept. */
    removeManualSubject(id: string): Promise<void>
  }

  items: {
    list(): Promise<AcademicItem[]>
    create(input: CreateItemInput): Promise<AcademicItem>
    /**
     * Change what the student wrote about an item. Only the keys present in
     * `patch` change; an unknown id is an error, never a quiet no-op.
     */
    update(id: string, patch: UpdateItemPatch): Promise<AcademicItem>
    setDone(id: string, done: boolean): Promise<void>
    remove(id: string): Promise<void>
  }

  resources: {
    list(): Promise<Resource[]>
    create(input: CreateResourceInput): Promise<Resource>
    /** Removes the row and, for a `file`, the stored object too. */
    remove(id: string): Promise<void>
    /**
     * Uploaded files — only where there is somewhere private to keep them
     * (Cloud's Storage bucket). A Local vault leaves this out for now and the UI
     * says so. Check for the capability, never for the mode.
     */
    files?: {
      /** A short-lived URL (60 min) to open or download a `file` resource. */
      openUrl(resource: Resource): Promise<string>
    }
  }

  /**
   * The study plan: goals, sittings and how the student studies. One document,
   * replaced whole by a pure function of the previous one. That function may run more
   * than once: when another device wrote in between, it is repeated over what it left.
   */
  study: {
    get(): Promise<StudyData>
    update(change: (current: StudyData) => StudyData): Promise<StudyData>
  }

  /*
   * Account-level capabilities exist only where there is an account (Cloud).
   * A Local workspace has no profile, nothing to delete — the data is the
   * student's own files — and measures nothing, so it leaves these out and the
   * UI does not offer them. Check for the capability, never for the mode.
   */

  /** The account's own settings. */
  profile?: {
    get(): Promise<AccountProfile>
    /** `true` stamps the moment of consent; `false` stops future events at once. */
    setMetricsConsent(consent: boolean): Promise<void>
  }

  /** Permanently delete the signed-in account and every row it owns. */
  account?: {
    delete(): Promise<void>
  }

  /** "Contanos algo": free text the student chose to send. */
  feedback?: {
    send(input: SendFeedbackInput): Promise<void>
  }

  /** Click counters behind `track()`. Never content. Rejected by the database without consent. */
  telemetry?: {
    record(name: EventName, ref: string | null): Promise<void>
  }
}

export interface AccountProfile {
  metricsConsent: boolean
  metricsConsentAt: string | null
}

/** Mirrors the `feedback.body` check in the database. */
export const FEEDBACK_MAX = 2000

export interface SendFeedbackInput {
  body: string
  /** Where the student was, e.g. `/today`. */
  route: string | null
  appVersion: string | null
}

/**
 * A curriculum resolved into everything the plan screen needs in one round trip.
 *
 * `prerequisites` being empty is **not** the same as a plan having no
 * correlativas — UNR FCEIA publishes none, and screens must say so rather than
 * let an empty list read as "nothing blocks you". Every backend must preserve
 * that distinction.
 */
export interface CurriculumBundle {
  curriculum: Curriculum | null
  /** The carrera this plan belongs to — what the student calls their degree. */
  programName: string | null
  subjects: CurriculumSubject[]
  prerequisites: PrerequisiteEdge[]
  /**
   * Does the source publish correlativas for this plan at all?
   *
   * This field is the distinction, and it exists because the type could not
   * express it before: with only `prerequisites`, an empty array meant both "we
   * asked and there are none" and "nobody has told us". Callers were left to
   * infer from `prerequisites.length === 0`, which answers UNKNOWN for a plan
   * that genuinely has no correlativas — Campus asserting an academic fact it
   * does not have.
   *
   * `false` → an empty `prerequisites` array means UNKNOWN. Never render it as
   * "nothing blocks you".
   */
  prerequisitesKnown: boolean
  /** Why they are unknown, in the student's language. Only meaningful when `prerequisitesKnown` is false. */
  prerequisitesNote: string | null
}

export interface SaveContextInput {
  institutionId: string | null
  academicUnitId: string | null
  programId: string | null
  curriculumId: string | null
  unmappedLabel: string | null
}

export interface SetSubjectStatusInput {
  curriculumSubjectId: string
  /** `null` clears the stored status, returning the subject to derived state. */
  status: StoredSubjectStatus | null
  grade?: number | null
  /** The ciclo lectivo of the cursada, as a date in it. Absent keeps what is stored. */
  startedAt?: string | null
  /** Aplazos so far. Absent keeps what is stored. */
  failedFinals?: number
  /** The subject is one the student typed in, not a catalog row. */
  manual?: boolean
}

export interface AddManualSubjectInput {
  name: string
  yearLevel: number
  term: Term
}

export interface CreateItemInput {
  title: string
  kind: AcademicItemKind
  curriculumSubjectId: string | null
  dueAt: string | null
  notes?: string | null
}

/**
 * An edit to an item. Absent keys are left as they are; `null` clears.
 *
 * `dueAt` / `startsAt` are stored exactly as given: the date-only marker
 * (`features/items/due.ts`) travels inside the instant, so a backend must never
 * re-derive or round it.
 */
export interface UpdateItemPatch {
  title?: string
  kind?: AcademicItemKind
  /** A catalog subject or one the student typed in; `null` for none. */
  curriculumSubjectId?: string | null
  startsAt?: string | null
  dueAt?: string | null
  notes?: string | null
  status?: AcademicItemStatus
}

export type CreateResourceInput = CreateTextResourceInput | CreateFileResourceInput

export interface CreateTextResourceInput {
  title: string
  kind: Extract<ResourceKind, 'link' | 'note'>
  curriculumSubjectId: string | null
  url: string | null
  body: string | null
}

/** A PDF, image or document the student uploads (≤ 20 MB, see `@/domain/material-file`). */
export interface CreateFileResourceInput {
  title: string
  kind: 'file'
  curriculumSubjectId: string | null
  file: File
}

/**
 * Errors reach the student, so they are written for a student.
 *
 * `context` is the human sentence; `cause` is the technical detail worth keeping.
 */
export function backendError(context: string, cause: string): never {
  throw new Error(`${context}: ${cause}`)
}
