import type { ReactNode } from 'react'

import type { StatusGroupId } from '@/domain/status-groups'
import type { SubjectStatus } from '@/domain/types'

/**
 * The one status vocabulary: mark, tone and word, used by the row glyph, the
 * status control, the Materias filters and the summary panels.
 *
 * One family drawn for 16px: a ring that fills as the subject advances (dashed →
 * empty → half → three quarters → a solid disc). Colour lives in the mark and
 * nowhere else, and it is never the only carrier: every status has its own SHAPE,
 * so a colour-blind student, a greyscale print and a screen reader (via the label)
 * all read the same thing.
 */
export interface StatusSpec {
  /** Drawn on a 16-unit box, in `currentColor`. */
  mark: ReactNode
  tone: string
}

const RING = (
  <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
)
const DISC = <circle cx="8" cy="8" r="7" />

/** What is cut out of a disc: painted in the colour of the surface under it. */
const Cut = ({ d }: { d: string }) => (
  <path
    d={d}
    fill="none"
    stroke="var(--color-paper-elevated)"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
  />
)

export const STATUS: Record<SubjectStatus, StatusSpec> = {
  pending: {
    mark: (
      <circle
        cx="8"
        cy="8"
        r="6.25"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeDasharray="1.9 3.01"
      />
    ),
    tone: 'text-ink-muted',
  },
  available: { mark: RING, tone: 'text-ink' },
  in_progress: {
    mark: (
      <>
        {RING}
        <path d="M8 4.1a3.9 3.9 0 0 1 0 7.8Z" />
      </>
    ),
    tone: 'text-accent',
  },
  // Three quarters: the cursada is behind, the final is what is missing.
  regularized: {
    mark: (
      <>
        {RING}
        <path d="M8 4.1A3.9 3.9 0 1 1 4.1 8H8Z" />
      </>
    ),
    tone: 'text-accent',
  },
  passed: {
    mark: (
      <>
        {DISC}
        <Cut d="m5.1 8.2 2 2 3.8-4.2" />
      </>
    ),
    tone: 'text-success-ink',
  },
  equivalent: {
    mark: (
      <>
        {DISC}
        <Cut d="M5.4 6.6h5.2M5.4 9.4h5.2" />
      </>
    ),
    tone: 'text-success-ink',
  },
  blocked: {
    mark: (
      <>
        <path
          d="M5.6 7.4V5.6a2.4 2.4 0 0 1 4.8 0v1.8"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <rect x="3.7" y="7" width="8.6" height="6.2" rx="1.9" />
      </>
    ),
    tone: 'text-ink-faint',
  },
  failed: {
    mark: (
      <>
        {DISC}
        <Cut d="m5.8 5.8 4.4 4.4m0-4.4-4.4 4.4" />
      </>
    ),
    tone: 'text-danger',
  },
}

/**
 * The status that stands for each Materias group, so a filter shows the same
 * glyph as the rows it lists.
 */
export const GROUP_STATUS: Readonly<Record<StatusGroupId, SubjectStatus>> = {
  disponibles: 'available',
  cursando: 'in_progress',
  final_pendiente: 'regularized',
  aprobadas: 'passed',
}
