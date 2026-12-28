import type { EditorView } from '@codemirror/view'
import { CalendarDays, Hash, Plus, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'

import { HEAD_EDIT, topChanged } from './editor/body'
import { setProperty, type Property } from './editor/properties'

/** What the head already says, or only says something to Campus. */
const QUIET = new Set(['title', 'type', 'aliases', 'cssclasses'])
const day = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
const dayOf = (date: string) => {
  const [year, month, at] = date.split('-').map(Number)
  return day.format(new Date(year!, month! - 1, at))
}

/**
 * The top of a note: its title, which is also the name of its file, and what is said about
 * it. It scrolls away with the text.
 */
export function NoteHead({
  view,
  title,
  fixedTitle,
  properties,
  readOnly,
  onTitle,
}: {
  view: EditorView | null
  title: string
  /** A day is not renamed. */
  fixedTitle: string | null
  properties: readonly Property[]
  readOnly: boolean
  /** Resolves false when it could not be called that. */
  onTitle?: (title: string) => Promise<boolean>
}) {
  const change = (key: string, value: string | string[] | null) => {
    const changes = view && setProperty(view.state.doc, key, value)
    if (changes) view.dispatch({ changes, effects: topChanged.of(null), userEvent: HEAD_EDIT })
  }
  const list = (key: string) => {
    const found = properties.find((each) => each.key.toLowerCase() === key)
    return Array.isArray(found?.value) ? found.value : found?.value ? [found.value] : []
  }
  const tags = list('tags')
  const rest = properties.filter(
    (each) => !QUIET.has(each.key.toLowerCase()) && each.key.toLowerCase() !== 'tags',
  )
  const shown = rest.filter((each) => !(fixedTitle && each.kind === 'date'))
  if (readOnly && shown.length === 0 && tags.length === 0)
    return (
      <header className="note-head">
        <Title title={title} fixed={fixedTitle ?? title} view={view} />
      </header>
    )

  return (
    <header className="note-head">
      <Title
        title={title}
        fixed={fixedTitle ?? (readOnly || !onTitle ? title : null)}
        view={view}
        onTitle={onTitle}
      />
      <div className="note-facts">
        {shown.map((property) => (
          <span key={property.key} className="note-fact" data-kind={property.kind}>
            {property.kind === 'date' ? (
              <>
                <CalendarDays aria-hidden="true" />
                <span title={property.key}>{dayOf(String(property.value))}</span>
              </>
            ) : (
              <>
                <b>{property.key}</b>
                {property.kind === 'text' && !readOnly ? (
                  <Words
                    label={property.key}
                    value={String(property.value)}
                    onChange={(value) => change(property.key, value || null)}
                  />
                ) : (
                  <span>
                    {Array.isArray(property.value) ? property.value.join(', ') : property.value}
                  </span>
                )}
              </>
            )}
            {!readOnly && property.kind !== 'raw' && (
              <button
                type="button"
                aria-label={`Quitar ${property.key}`}
                onClick={() => change(property.key, null)}
              >
                <X aria-hidden="true" />
              </button>
            )}
          </span>
        ))}
        {tags.map((tag) => (
          <span key={tag} className="note-fact" data-kind="tag">
            <Hash aria-hidden="true" />
            <span>{tag}</span>
            {!readOnly && (
              <button
                type="button"
                aria-label={`Quitar la etiqueta ${tag}`}
                onClick={() =>
                  change(
                    'tags',
                    tags.filter((each) => each !== tag),
                  )
                }
              >
                <X aria-hidden="true" />
              </button>
            )}
          </span>
        ))}
        {!readOnly && (
          <AddFact
            onAdd={(text) => {
              // `profe: Ana` is something said about the note; anything else, a tag.
              const said = /^([^:]+):\s*(\S.*)$/.exec(text)
              if (said) return change(said[1]!.trim(), said[2]!.trim())
              const tag = text.replace(/^#/, '').trim().replace(/\s+/g, '-')
              if (tag && !tags.includes(tag)) change('tags', [...tags, tag])
            }}
          />
        )}
      </div>
    </header>
  )
}

function Title({
  title,
  fixed,
  view,
  onTitle,
}: {
  title: string
  fixed: string | null
  view: EditorView | null
  onTitle?: (title: string) => Promise<boolean>
}) {
  const field = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState(title)
  const [last, setLast] = useState(title)
  if (last !== title) {
    setLast(title)
    setText(title)
  }
  // As tall as what it says, wherever the browser does not do it by itself.
  useLayoutEffect(() => {
    const el = field.current
    if (!el || CSS.supports?.('field-sizing', 'content')) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [text])

  if (fixed !== null) return <h2 className="note-title">{fixed}</h2>

  const settle = async () => {
    const wanted = text.replace(/\s+/g, ' ').trim()
    if (wanted === title) return setText(title)
    if (!(await onTitle?.(wanted))) setText(title)
  }
  const intoText = () => {
    if (!view) return
    view.focus()
    view.dispatch({ selection: { anchor: 0 }, userEvent: 'select', scrollIntoView: true })
  }
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const { selectionStart, value } = event.currentTarget
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      intoText()
    } else if (event.key === 'ArrowDown' && selectionStart === value.length) {
      event.preventDefault()
      intoText()
    } else if (event.key === 'Escape') {
      setText(title)
      intoText()
    }
  }
  return (
    <textarea
      ref={field}
      data-bare
      rows={1}
      className="note-title"
      aria-label="Título"
      placeholder="Sin título"
      spellCheck={false}
      value={text}
      onChange={(event) => setText(event.target.value.replace(/\n/g, ' '))}
      onKeyDown={onKeyDown}
      onBlur={() => void settle()}
    />
  )
}

/** A few words that are changed where they are. */
function Words({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  const [text, setText] = useState(value)
  const [last, setLast] = useState(value)
  if (last !== value) {
    setLast(value)
    setText(value)
  }
  return (
    <input
      data-bare
      type="text"
      aria-label={label}
      value={text}
      size={Math.max(3, text.length)}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => text.trim() !== value && onChange(text.trim())}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setText(value)
        if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur()
      }}
    />
  )
}

function AddFact({ onAdd }: { onAdd: (text: string) => void }) {
  const [text, setText] = useState('')
  const add = () => {
    if (text.trim()) onAdd(text.trim())
    setText('')
  }
  return (
    <label className="note-fact" data-kind="add">
      <Plus aria-hidden="true" />
      <input
        data-bare
        type="text"
        aria-label="Agregar etiqueta"
        placeholder="etiqueta"
        value={text}
        size={Math.max(8, text.length)}
        onChange={(event) => setText(event.target.value)}
        onBlur={add}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ',') return
          event.preventDefault()
          add()
        }}
      />
    </label>
  )
}
