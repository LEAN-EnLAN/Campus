/**
 * Campus domain types.
 *
 * These are hand-written and deliberately NOT the database row types. `src/lib/db`
 * maps rows onto these so screens never depend on column names.
 *
 * This module — and everything else in `src/domain` — must stay pure: no React,
 * no Supabase, no I/O. See the campus-frontend skill.
 */

// --- Academic reference data -------------------------------------------------

export type AcademicUnitKind =
  'faculty' | 'regional_faculty' | 'school' | 'department' | 'institute'

export type Term = 'anual' | '1c' | '2c'

export interface Institution {
  id: string
  slug: string
  name: string
  shortName: string
  country: string
}

export interface AcademicUnit {
  id: string
  institutionId: string
  parentId: string | null
  kind: AcademicUnitKind
  name: string
  slug: string
}

export interface Program {
  id: string
  academicUnitId: string
  name: string
  degreeType: string
  durationHint: string | null
}

export interface Curriculum {
  id: string
  programId: string
  name: string
  version: string
  sourceUrl: string | null
  sourceKind: 'html' | 'pdf' | 'manual' | null
  sourceFetchedAt: string | null
}

/** A subject as it appears *inside a specific curriculum*. */
export interface CurriculumSubject {
  id: string
  curriculumId: string
  subjectId: string
  code: string | null
  name: string
  normalizedName: string
  yearLevel: number
  term: Term
  credits: number | null
  elective: boolean
  displayOrder: number
  /**
   * The student typed this subject in because their carrera is not in Campus.
   * A manual subject carries no correlativas and never gets an availability claim.
   */
  manual?: boolean
}

/** What a correlativa is FOR: cursar the subject, or rendir its final. */
export type PrerequisiteKind = 'to_take' | 'to_pass' | 'recommended'

/** How far the required subject must have got: cursada (regularizada) or aprobada. */
export type RequiredLevel = 'regularized' | 'passed'

/**
 * A prerequisite edge between two curriculum subjects.
 * `subjectId` requires `requiredSubjectId`.
 */
export interface PrerequisiteEdge {
  curriculumSubjectId: string
  requiredCurriculumSubjectId: string
  kind: PrerequisiteKind
  /**
   * The level the source asks for. A plan can demand a subject APROBADA just to
   * cursar the next one (UTN's Ord. 1878 does). When a source does not say, it is
   * the usual reading: regularizada to cursar, aprobada to rendir.
   */
  requires?: RequiredLevel
}

// --- User state --------------------------------------------------------------

/**
 * Statuses a student can explicitly hold for a subject.
 *
 * `available` and `pending` are NOT stored — they are derived by
 * `computeAvailability`. Storing them would let the database drift out of sync
 * with the prerequisite graph.
 */
export type StoredSubjectStatus =
  'in_progress' | 'regularized' | 'passed' | 'failed' | 'equivalent'

/** Stored statuses plus the two derived ones, plus `blocked`. */
export type SubjectStatus = StoredSubjectStatus | 'pending' | 'available' | 'blocked'

export interface UserSubjectState {
  curriculumSubjectId: string
  status: StoredSubjectStatus
  grade: number | null
  /** A day of the ciclo lectivo it was taken in; only the year is read. */
  startedAt: string | null
  /** Finals failed since the cursada was approved (aplazos). Absent reads as 0. */
  failedFinals?: number
  completedAt: string | null
  notes: string | null
}

/**
 * A subject the student added by hand (their carrera is not in the catalog).
 *
 * It owns its status: there is no curriculum row for a state to point at.
 */
export interface ManualSubject {
  id: string
  name: string
  yearLevel: number
  term: Term
  status: StoredSubjectStatus | null
  grade: number | null
}

export type AcademicItemKind =
  'task' | 'assignment' | 'midterm' | 'final' | 'registration' | 'class' | 'custom'

export type AcademicItemStatus = 'open' | 'done' | 'cancelled'

export interface AcademicItem {
  id: string
  curriculumSubjectId: string | null
  kind: AcademicItemKind
  title: string
  startsAt: string | null
  dueAt: string | null
  status: AcademicItemStatus
  notes: string | null
}

export type ResourceKind = 'link' | 'note' | 'file'

export interface Resource {
  id: string
  curriculumSubjectId: string | null
  kind: ResourceKind
  title: string
  url: string | null
  /** Set only for `kind: 'file'`: where the uploaded object lives. */
  storagePath: string | null
  body: string | null
  createdAt: string
  /** Set only for `kind: 'file'`. Optional so link/note rows written before files existed still read. */
  mimeType?: string | null
  sizeBytes?: number | null
}

export interface AcademicContext {
  id: string
  institutionId: string | null
  academicUnitId: string | null
  programId: string | null
  curriculumId: string | null
  /** Set when the student's plan is not in Campus yet (CAP-ONBOARD-002). */
  unmappedLabel: string | null
  isActive: boolean
}

// --- Derived views -----------------------------------------------------------

/** A curriculum subject resolved against the student's own state. */
export interface SubjectView extends CurriculumSubject {
  status: SubjectStatus
  grade: number | null
  notes: string | null
  /** The ciclo lectivo the student took it in, if they said so. */
  cursadaYear?: number | null
  /** Aplazos since the cursada was approved. Absent reads as 0. */
  failedFinals?: number
  /**
   * The year whose February–March mesas are the last without correlativas. Null
   * when the reglamento is not one we read or the year of the cursada is unknown.
   * See `study-rules.ts`.
   */
  freeFinalUntil?: number | null
  /**
   * Prerequisites that are not yet satisfied. Populated whenever the correlativa
   * data says something is missing, whatever the stored status: a conflict is
   * surfaced, never overwritten.
   */
  missingRequirements: MissingRequirement[]
  /**
   * Every `to_take` / `to_pass` requirement of this subject with whether it is
   * met. A subset of these is `missingRequirements`. Advisory edges are omitted.
   */
  requirements: RequirementItem[]
  /** Curriculum subject ids this one unlocks. */
  unlocks: string[]
}

export interface MissingRequirement {
  curriculumSubjectId: string
  name: string
  kind: PrerequisiteKind
  /** What the student still has to reach. */
  needs: 'cursar' | 'aprobar'
}

export interface RequirementItem extends MissingRequirement {
  met: boolean
}

export interface YearGroup {
  yearLevel: number
  subjects: SubjectView[]
}

export interface ProgressSummary {
  total: number
  passed: number
  inProgress: number
  regularized: number
  available: number
  blocked: number
  pending: number
  failed: number
  equivalent: number
  /**
   * Subjects the student marked Regularizada/Aprobada while the plan says a
   * requirement is still unmet. They count in the totals — the student knows
   * about equivalencias and exceptions — but the screen says how many.
   */
  flagged: number
  /** Passed + equivalent over total, 0–1. */
  ratio: number
  creditsEarned: number | null
  creditsTotal: number | null
}
