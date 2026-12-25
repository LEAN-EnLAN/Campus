import type { ReactNode } from 'react'

import { StatusGlyph, statusLabel } from '@/components/academic-status'
import type { SubjectStatus } from '@/domain/types'
import { cn } from '@/lib/utils'

/** A read-only status: a quiet pill, the colour stays in the mark. */
export function StatusPill({
  status,
  children,
  className,
}: {
  status: SubjectStatus
  /** Replaces the status word, e.g. "Cumplida". The glyph stays the status's own. */
  children?: ReactNode
  className?: string
}) {
  return (
    <span className={cn('status-pill', className)}>
      <StatusGlyph status={status} className="[&_svg]:size-3.5" />
      {children ?? statusLabel(status)}
    </span>
  )
}
