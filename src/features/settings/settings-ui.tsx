import { useId, type ReactNode } from 'react'

import { cn } from '@/lib/utils'

/**
 * The anatomy of every Ajustes section (styles in `styles/settings.css`): panes
 * of `name … control` rows. There is no room for a description on purpose: if a
 * row needs one, its name is wrong.
 */
export function SettingsGroup({
  title,
  children,
}: {
  /** Only to tell two groups of the same section apart. */
  title?: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <div
      className="settings-group"
      role={title ? 'group' : undefined}
      aria-labelledby={title ? id : undefined}
    >
      {title ? <h3 id={id}>{title}</h3> : null}
      <div className="settings-pane">{children}</div>
    </div>
  )
}

/** `labelFor` makes the name a real `<label>` for the control beside it. */
export function SettingsRow({
  label,
  labelId,
  labelFor,
  wide = false,
  children,
}: {
  label?: string
  labelId?: string
  labelFor?: string
  /** The control takes the whole width, under the name. */
  wide?: boolean
  children: ReactNode
}) {
  const Title = labelFor ? 'label' : 'span'
  return (
    <div className={cn('settings-row', wide && 'settings-row-wide')}>
      {label ? (
        <Title
          id={labelId}
          className="settings-row-title"
          {...(labelFor ? { htmlFor: labelFor } : {})}
        >
          {label}
        </Title>
      ) : null}
      <div className="settings-row-control">{children}</div>
    </div>
  )
}

/** A row that is on or off. The whole row is the switch. */
export function SettingsSwitch({
  label,
  checked,
  disabled = false,
  onChange,
}: {
  label: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="settings-row">
      <span className="settings-row-title">{label}</span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  )
}

export function SettingsError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="settings-error">
      {children}
    </p>
  )
}

/** The fine print: one closed line at the foot of a section. */
export function SettingsFinePrint({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="settings-fine">
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  )
}
