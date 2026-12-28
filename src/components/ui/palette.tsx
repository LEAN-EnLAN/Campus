import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'

import { ArtIcon } from '@/components/art/icon'

import { useLayer } from './layers'

/**
 * A line to type in and a list to choose from, over the page: ⌘K, and in Notas the
 * switcher and the search. Mount it to open it.
 *
 * A combobox, wired the way the ARIA pattern says: the input keeps the focus and owns
 * `aria-activedescendant`, so the arrows move the highlight without ever moving the
 * focus into the list. Each row takes `option(index)`: the row IS the option, because
 * a `role="option"` may not hold another control.
 */
export function Palette({
  name,
  label,
  placeholder,
  query,
  onQuery,
  count,
  active,
  onActive,
  onChoose,
  onClose,
  empty = null,
  foot,
  children,
}: {
  /** Names the dialog. */
  name: string
  /** Names the field. */
  label: string
  placeholder: string
  query: string
  onQuery: (query: string) => void
  /** How many rows there are, across every group. */
  count: number
  active: number
  onActive: (index: number) => void
  onChoose: (index: number) => void
  onClose: () => void
  /** What is said when there is nothing to choose. */
  empty?: string | null
  foot?: ReactNode
  children: (option: (index: number) => object) => ReactNode
}) {
  const listId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  useLayer(true, panel, { onClose, initialFocus: input })
  // It may open on the last question: typing replaces it. Only now, not when the focus
  // comes back with the window in the middle of a word.
  useEffect(() => input.current?.select(), [])

  useEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView?.({ block: 'nearest' })
  }, [active])

  function onKeyDown(event: KeyboardEvent) {
    // An accent being composed: Enter and the arrows are still for the keyboard.
    if (event.nativeEvent.isComposing) return
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (event.key === 'Enter') onChoose(active)
    else if (step) onActive((active + step + count) % Math.max(1, count))
    else return
    event.preventDefault()
  }

  const option = (index: number) => ({
    id: `${listId}-option-${index}`,
    role: 'option',
    'aria-selected': index === active,
    className: 'palette-row',
    onPointerMove: () => index !== active && onActive(index),
    onClick: () => onChoose(index),
  })

  return (
    <div className="palette-place">
      <div aria-hidden="true" className="palette-scrim" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={name}
        className="palette"
        // A click on a heading or a row never takes the focus out of the field.
        onMouseDown={(event) => event.target !== input.current && event.preventDefault()}
      >
        <div className="palette-field">
          <ArtIcon name="buscar" />
          <input
            data-bare
            ref={input}
            type="text"
            role="combobox"
            aria-expanded={count > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={count > 0 ? `${listId}-option-${active}` : undefined}
            aria-label={label}
            placeholder={placeholder}
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            onKeyDown={onKeyDown}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
          />
        </div>
        {empty ? (
          <p role="status" className="palette-empty">
            {empty}
          </p>
        ) : null}
        <div
          ref={list}
          id={listId}
          role="listbox"
          aria-label="Resultados"
          className="palette-list"
          hidden={count === 0}
        >
          {children(option)}
        </div>
        {foot}
      </div>
    </div>
  )
}
