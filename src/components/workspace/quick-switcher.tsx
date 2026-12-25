import { useEffect, useRef, useState } from 'react'

import { ArtIcon } from '@/components/art/icon'

import { useKnowledge } from '@/lib/knowledge/provider'

/**
 * Ctrl/Cmd+P — the quick switcher. Titles, not content: "take me to the note I
 * mean" in three keystrokes. Full-text search is a different question and
 * lives in the search dialog.
 *
 * Empty query shows recents first, because the note a student wants is almost
 * always one they touched today.
 */
export function QuickSwitcher({
  open,
  onClose,
  onOpen,
}: {
  open: boolean
  onClose: () => void
  onOpen: (path: string) => void
}) {
  const { index, version, recents } = useKnowledge()
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setCursor(0)
      // Focus after the dialog paints; an unfocused palette is a broken palette.
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  if (!open) return null

  // `version` keys the memoization implicitly: results recompute per render,
  // and renders happen exactly when knowledge changes.
  void version
  const results = index.quickMatch(query, recents)

  const pick = (path: string) => {
    onOpen(path)
    onClose()
  }

  return (
    <div className="palette-place">
      <div aria-hidden="true" className="palette-scrim" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="Abrir nota" className="palette">
        <div className="palette-field">
          <ArtIcon name="buscar" />
          <input
            data-bare
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setCursor(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose()
              else if (e.key === 'ArrowDown') {
                e.preventDefault()
                setCursor((c) => Math.min(c + 1, results.length - 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setCursor((c) => Math.max(c - 1, 0))
              } else if (e.key === 'Enter' && results[cursor]) {
                e.preventDefault()
                pick(results[cursor].path)
              }
            }}
            placeholder="Abrir nota…"
            aria-label="Buscar nota por título"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <ul role="listbox" aria-label="Resultados" className="palette-list">
          {results.length === 0 && (
            <li className="palette-heading">
              {query ? 'Ninguna nota coincide.' : 'Todavía no hay notas en tu carpeta.'}
            </li>
          )}
          {results.map((r, i) => (
            <li
              key={r.path}
              role="option"
              aria-selected={i === cursor}
              className="palette-row"
              onPointerMove={() => setCursor(i)}
              onClick={() => pick(r.path)}
            >
              <ArtIcon name="notas" active={i === cursor} />
              <span className="palette-title">{r.title}</span>
              <span className="palette-detail">{r.path}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
