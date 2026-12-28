import { CircleAlert, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { Illustration } from '@/components/ui/illustration'
import type { IllustrationName } from '@/components/ui/illustrations'
import { cn } from '@/lib/utils'

/**
 * Quiet academic empty state. The illustration is a registry name, so the
 * surface gets the raster when one exists and never hard-codes a file. It is
 * decorative: the title beside it already says what it shows.
 */
export function EmptyState({
  icon: Icon,
  illustration,
  title,
  action,
  quiet = false,
  className,
}: {
  icon?: LucideIcon
  /** A key of the illustration registry, e.g. `courses-empty`. */
  illustration?: IllustrationName
  /** The sentence. One. */
  title: string
  /** At most one. */
  action?: ReactNode
  /** No pane of its own, for inside a section that already has its own heading. */
  quiet?: boolean
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-2',
        quiet ? 'items-start py-3' : 'empty-pane items-center px-6 py-14 text-center',
        className,
      )}
    >
      {illustration ? (
        <Illustration name={illustration} decorative size={quiet ? 'sm' : 'md'} />
      ) : null}
      {Icon ? <Icon aria-hidden="true" className="text-ink-faint size-5" /> : null}
      <p
        className={
          quiet ? 'text-ink-muted text-sm' : 'text-ink tracking-title text-lg font-semibold'
        }
      >
        {title}
      </p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  )
}

/**
 * Skeleton rows for a loading list — same rhythm as the real rows. The bars are
 * decoration; a screen reader hears "Cargando…" instead of nothing (or, worse,
 * the empty state of a list that has not arrived yet).
 */
export function LoadingRows({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn('flex flex-col', className)}>
      <span className="sr-only">Cargando…</span>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="border-rule-soft flex items-center gap-3 border-b-(length:--hairline) py-3.5"
        >
          <span className="bg-fill-strong size-3 shrink-0 rounded-full" />
          <span
            className="bg-fill-strong h-3.5 rounded"
            style={{ width: `${52 + ((i * 13) % 28)}%` }}
          />
        </div>
      ))}
    </div>
  )
}

/**
 * A failed query, phrased for a student rather than for a log. The same pane as an empty
 * list, and never a red box: the mark says what it is, the words say what happened.
 */
export function ErrorState({
  title = 'No pudimos cargar esto',
  error,
  onRetry,
  illustration,
  quiet = false,
  className,
}: {
  title?: string
  error?: Error | null
  onRetry?: () => void
  /** Only when the error IS the screen (nothing else loaded). Decorative. */
  illustration?: IllustrationName
  /** No pane of its own, for inside a section that already is one. */
  quiet?: boolean
  className?: string
}) {
  const whole = Boolean(illustration)
  return (
    <div
      className={cn(
        whole
          ? 'empty-pane flex flex-col items-center gap-2 px-6 py-14 text-center'
          : 'flex flex-wrap items-center gap-x-3 gap-y-2 text-sm',
        !whole && (quiet ? 'py-2' : 'empty-pane py-3 pr-3 pl-4.5'),
        className,
      )}
    >
      {illustration ? <Illustration name={illustration} decorative size="md" /> : null}
      <div role="alert" className={cn(!whole && 'flex min-w-[min(12rem,100%)] flex-1 gap-3')}>
        {whole ? null : (
          <CircleAlert aria-hidden="true" className="text-danger mt-0.5 size-4 shrink-0" />
        )}
        <div className="min-w-0">
          <p
            className={cn(
              'text-ink',
              whole ? 'tracking-title text-lg font-semibold' : 'font-medium',
            )}
          >
            {title}
          </p>
          {error ? (
            <p className="text-ink-muted mt-0.5 text-sm wrap-anywhere">{error.message}</p>
          ) : null}
        </div>
      </div>
      {onRetry ? (
        <Button size={whole ? 'md' : 'sm'} onClick={onRetry} className={cn(whole && 'mt-2')}>
          Reintentar
        </Button>
      ) : null}
    </div>
  )
}
