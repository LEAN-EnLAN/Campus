import { Search } from 'lucide-react'
import { useId } from 'react'
import type {
  InputHTMLAttributes,
  ReactNode,
  Ref,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react'

import { cn } from '@/lib/utils'

/**
 * Form field primitives: a label, a control, its hint and its error, wired with
 * real `htmlFor` / `aria-describedby` / `aria-invalid`. An error carries words,
 * never only a colour. How the control itself looks is in `styles/controls.css`,
 * for every control in the app.
 */

interface FieldShellProps {
  label: string
  hint?: string
  error?: string | null
  required?: boolean
  children: (ids: {
    id: string
    describedBy: string | undefined
    invalid: boolean
  }) => ReactNode
  className?: string
}

export function Field({ label, hint, error, required, children, className }: FieldShellProps) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy =
    [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-ink text-sm font-medium">
        {label}
        {required ? (
          <span className="text-ink-muted ml-1" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>

      {children({ id, describedBy, invalid: Boolean(error) })}

      {hint ? (
        <p id={hintId} className="text-ink-muted text-xs">
          {hint}
        </p>
      ) : null}

      {error ? (
        // `role="alert"`: a message that appears next to a field the student
        // cannot see (or is not looking at) has to be announced, not just drawn.
        <p id={errorId} role="alert" className="text-danger text-xs font-medium">
          {error}
        </p>
      ) : null}
    </div>
  )
}

/**
 * A decorative icon at the start of a control. Give the control `pl-10` to
 * make room; the icon is `aria-hidden` because the label already names it.
 */
export function FieldLeadingIcon({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className="text-ink-muted pointer-events-none absolute top-1/2 left-3.5 flex -translate-y-1/2 [&_svg]:size-4"
    >
      {children}
    </span>
  )
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
  label: string
  hint?: string
  error?: string | null
  /** A decorative icon inside the control, before the text. */
  leadingIcon?: ReactNode
  /** React 19 passes refs as an ordinary prop — no forwardRef needed. */
  ref?: Ref<HTMLInputElement>
}

export function TextField({
  label,
  hint,
  error,
  leadingIcon,
  className,
  ...props
}: InputProps) {
  return (
    <Field label={label} hint={hint} error={error} required={props.required}>
      {({ id, describedBy, invalid }) => (
        <div className="relative">
          {leadingIcon ? <FieldLeadingIcon>{leadingIcon}</FieldLeadingIcon> : null}
          <input
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            className={cn(leadingIcon && 'pl-10', className)}
            {...props}
          />
        </div>
      )}
    </Field>
  )
}

type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> & {
  label: string
  hint?: string
  error?: string | null
}

export function SelectField({
  label,
  hint,
  error,
  className,
  children,
  ...props
}: SelectProps) {
  return (
    <Field label={label} hint={hint} error={error} required={props.required}>
      {({ id, describedBy, invalid }) => (
        <select
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          className={className}
          {...props}
        >
          {children}
        </select>
      )}
    </Field>
  )
}

type TextareaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> & {
  label: string
  hint?: string
  error?: string | null
}

export function TextareaField({ label, hint, error, className, ...props }: TextareaProps) {
  return (
    <Field label={label} hint={hint} error={error} required={props.required}>
      {({ id, describedBy, invalid }) => (
        <textarea
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          className={className}
          {...props}
        />
      )}
    </Field>
  )
}

/** Looking for something in a list that is already on the screen. */
export function SearchField({
  label,
  className,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: string }) {
  return (
    <div className={cn('search-field relative flex-1', className)}>
      <FieldLeadingIcon>
        <Search />
      </FieldLeadingIcon>
      <input type="search" aria-label={label} className="pl-10" {...props} />
    </div>
  )
}
