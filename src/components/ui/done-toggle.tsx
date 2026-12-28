import { Check } from 'lucide-react'

import { cn } from '@/lib/utils'

/**
 * The circle that marks something as done. It is drawn at 20px, for the rhythm of the
 * rows, and answers over 44px: it is the most tapped control of the app.
 */
export function DoneToggle({
  title,
  done,
  pending = false,
  onToggle,
}: {
  /** Whose circle it is, for its name. */
  title: string
  done: boolean
  /** The change is in flight: it waits instead of taking a second tap. */
  pending?: boolean
  onToggle: (done: boolean) => void
}) {
  return (
    <button
      type="button"
      onClick={() => onToggle(!done)}
      aria-pressed={done}
      disabled={pending}
      aria-busy={pending}
      className={cn(
        'relative flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
        'disabled:cursor-progress disabled:opacity-50',
        'before:absolute before:-inset-3',
        done
          ? 'border-success bg-success text-on-tint'
          : 'border-field bg-paper-elevated hover:border-accent hover:text-accent text-transparent',
      )}
    >
      <Check aria-hidden="true" className="size-3" strokeWidth={3} />
      <span className="sr-only">
        {done ? `Marcar ${title} como pendiente` : `Marcar ${title} como hecho`}
      </span>
    </button>
  )
}
