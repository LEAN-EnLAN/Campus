import { Ellipsis } from 'lucide-react'
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import { cn } from '@/lib/utils'

import { Button } from './button'

export interface MenuAction {
  /** What the row says: "Editar". */
  label: string
  /** What it says aloud, with the thing it acts on: "Editar TP 1". */
  name: string
  icon: ReactNode
  onSelect: () => void
  danger?: boolean
}

/**
 * What can be done to a row, behind one button, where there is no room for an icon each.
 * A native popover: Escape and a tap outside close it, and the focus goes back to the
 * button. Its rows exist only while it is open, so a list of fifty is not fifty menus.
 */
export function MoreMenu({
  label,
  actions,
  className,
}: {
  /** Names the button after its row: "Más acciones de TP 1". */
  label: string
  actions: readonly MenuAction[]
  className?: string
}) {
  const id = useId()
  const menu = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)

  if (actions.length === 0) return null

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const rows = [...event.currentTarget.querySelectorAll('button')]
    const at = rows.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      event.key === 'ArrowDown'
        ? (at + 1) % rows.length
        : event.key === 'ArrowUp'
          ? (at + rows.length - 1) % rows.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? rows.length - 1
              : null
    if (next === null) return
    event.preventDefault()
    rows[next]?.focus()
  }

  return (
    <span className={cn('more-menu', className)}>
      <Button
        ref={trigger}
        variant="ghost"
        size="icon-touch"
        aria-label={label}
        aria-expanded={open}
        popoverTarget={id}
        // Safari does not focus a pressed button, so it is done by hand here and below:
        // the menu, and a dialog opened from it, give the focus back to whatever had it.
        onClick={(event) => event.currentTarget.focus()}
      >
        <Ellipsis aria-hidden="true" />
      </Button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="group"
        aria-label={label}
        className="menu-pop"
        // Before it shows, so it never appears empty; and they go once it is closed, or
        // the browser would have no focus of ours to give back.
        onBeforeToggle={(event) => {
          if (event.newState === 'open') setOpen(true)
        }}
        onToggle={(event) => {
          setOpen(event.newState === 'open')
          if (event.newState === 'open') event.currentTarget.querySelector('button')?.focus()
        }}
        onKeyDown={onKeyDown}
      >
        {open
          ? actions.map((action) => (
              <button
                key={action.label}
                type="button"
                aria-label={action.name}
                className={cn(
                  'campus-account-item',
                  action.danger && 'campus-account-item-danger',
                )}
                onClick={() => {
                  // First: the focus is back on the button when a dialog asks where it was.
                  menu.current?.hidePopover?.()
                  trigger.current?.focus()
                  action.onSelect()
                }}
              >
                {action.icon}
                {action.label}
              </button>
            ))
          : null}
      </div>
    </span>
  )
}
