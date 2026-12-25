import { useEffect, useRef, useState } from 'react'

import { ArtIcon } from '@/components/art/icon'

import { useKnowledge } from '@/lib/knowledge/provider'

/**
 * Ctrl/Cmd+Shift+F — full-text search over the vault. Content, tags, titles
 * and filenames, ranked by where the match lives. The quick switcher answers
 * "take me to the note I mean"; this answers "where did I write that?".
 */
export function SearchDialog({
  open,
  onClose,
  onOpen,
}: {
  open: boolean
  onClose: () => void
  onOpen: (path: string) => void
}) {
  const { index, version, building } = useKnowledge()
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)
  void version

  useEffect(() => {
    if (open) {
      setCursor(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  if (!open) return null

  const results = query.trim() ? index.search(query) : []

  const pick = (path: string) => {
    onOpen(path)
    onClose()
  }

  return (
    <div className="palette-place">
      <div aria-hidden="true" className="palette-scrim" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="Buscar en tus notas" className="palette">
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
            placeholder="Buscar en todas las notas…"
            aria-label="Buscar texto en tus notas"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div className="palette-list">
          {building && <p className="palette-heading">Indexando tus notas…</p>}
          {!building && query.trim() && results.length === 0 && (
            <p className="palette-heading">Nada contiene «{query}».</p>
          )}
          <ul role="listbox" aria-label="Resultados de búsqueda">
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
                <span className="grid min-w-0 flex-1 py-1">
                  <span className="palette-title">{r.title}</span>
                  <span className="palette-detail text-left">{r.snippet}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
