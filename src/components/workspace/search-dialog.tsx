import { useState } from 'react'

import { ArtIcon } from '@/components/art/icon'
import { Palette } from '@/components/ui/palette'

import { useKnowledge } from '@/lib/knowledge/provider'

/**
 * Ctrl/Cmd+Shift+F — full-text search over the vault. Content, tags, titles
 * and filenames, ranked by where the match lives. The quick switcher answers
 * "take me to the note I mean"; this answers "where did I write that?", so it keeps
 * the last question.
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
  // Read on every render: one happens exactly when what is known changes.
  const { index, building } = useKnowledge()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  if (!open) return null

  const results = query.trim() ? index.search(query) : []
  const close = () => {
    setActive(0)
    onClose()
  }

  return (
    <Palette
      name="Buscar en tus notas"
      label="Buscar texto en tus notas"
      placeholder="Buscar en todas las notas…"
      query={query}
      onQuery={(next) => {
        setQuery(next)
        setActive(0)
      }}
      count={results.length}
      active={active}
      onActive={setActive}
      onChoose={(i) => {
        const chosen = results[i]
        if (!chosen) return
        close()
        onOpen(chosen.path)
      }}
      onClose={close}
      empty={
        building
          ? 'Indexando tus notas…'
          : query.trim() && results.length === 0
            ? `Nada contiene «${query.trim()}».`
            : null
      }
    >
      {(option) =>
        results.map((note, i) => (
          <div key={note.path} {...option(i)}>
            <ArtIcon name="notas" active={i === active} />
            <span className="grid min-w-0 flex-1 py-1">
              <span className="palette-title">{note.title}</span>
              <span className="palette-detail">{note.snippet}</span>
            </span>
          </div>
        ))
      }
    </Palette>
  )
}
