import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  /** A decorative lucide icon before the label. */
  icon?: ReactNode
}

/**
 * A small set of mutually exclusive choices shown side by side (Claro / Oscuro /
 * Sistema). Toggle buttons with `aria-pressed` inside a named group: every
 * option is reachable with Tab and announced as "pressed" or not, which reads
 * better than a radio group for two to four short words. The thumb slides from one
 * to the next (`.seg` in `styles/controls.css`).
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  /** Names the group for assistive tech. */
  label: string
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn('seg', className)}>
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
          >
            {option.icon ? <span aria-hidden="true">{option.icon}</span> : null}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
