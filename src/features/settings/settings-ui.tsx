import type { ReactNode } from 'react'

/**
 * The anatomy of every Ajustes section (styles in `styles/settings.css`): panes
 * of `name … control` rows. There is no room for a description on purpose: if a
 * row needs one, its name is wrong.
 */
export function SettingsGroup({ children }: { children: ReactNode }) {
  return <div className="settings-pane">{children}</div>
}

/** `labelFor` makes the name a real `<label>` for the control beside it. */
export function SettingsRow({
  label,
  labelFor,
  children,
}: {
  label: string
  labelFor?: string
  children: ReactNode
}) {
  const Title = labelFor ? 'label' : 'span'
  return (
    <div className="settings-row">
      <Title className="settings-row-title" {...(labelFor ? { htmlFor: labelFor } : {})}>
        {label}
      </Title>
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
