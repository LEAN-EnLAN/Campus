import { Link } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

/**
 * One block of the materia page: a raised icon chip, the title, an optional
 * action, then the content indented under the title.
 */
export function CourseSection({
  id,
  icon,
  title,
  all,
  action,
  children,
  className,
}: {
  /** The heading's id; the section is labelled by it. */
  id: string
  /** A decorative lucide icon. */
  icon: ReactNode
  title: string
  /** Where all of it is, not only this materia's: the title takes there. */
  all?: '/calendar' | '/library' | '/vault'
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section aria-labelledby={id} className={cn('course-section', className)}>
      <div className="course-section-head">
        <span aria-hidden="true" className="course-chip">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={id} className="course-section-title">
            {all ? (
              <Link to={all}>
                {title}
                <ChevronRight aria-hidden="true" />
              </Link>
            ) : (
              title
            )}
          </h2>
        </div>
        {action ? <div className="course-section-action">{action}</div> : null}
      </div>
      <div className="course-section-body">{children}</div>
    </section>
  )
}
