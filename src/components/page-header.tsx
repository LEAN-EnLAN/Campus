import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

/**
 * Page header: the name of the screen at app size, and what you can do from here.
 */
export function PageHeader({
  title,
  actions,
  className,
}: {
  title: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <header className={cn('blue-screen-head', className)}>
      <div className="min-w-0 flex-1 basis-36">
        <h1 className="page-title">{title}</h1>
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  )
}

/** What a group of rows is, and how many there are. */
export function SectionHeading({
  children,
  aside,
  id,
  className,
}: {
  children: ReactNode
  aside?: ReactNode
  id?: string
  className?: string
}) {
  return (
    <div className={cn('section-name', className)}>
      <h2 id={id}>{children}</h2>
      {aside ? <span>{aside}</span> : null}
    </div>
  )
}
