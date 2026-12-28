import { useState } from 'react'

import { ArtIcon } from '@/components/art/icon'
import { Palette } from '@/components/ui/palette'

import { useKnowledge } from '@/lib/knowledge/provider'

interface Props {
  open: boolean
  onClose: () => void
  onOpen: (path: string) => void
}

/**
 * Ctrl/Cmd+P — the quick switcher. Titles, not content: "take me to the note I
 * mean" in three keystrokes. Full-text search is a different question and
 * lives in the search dialog.
 *
 * Empty query shows recents first, because the note a student wants is almost
 * always one they touched today.
 */
export function QuickSwitcher({ open, ...props }: Props) {
  return open ? <Switcher {...props} /> : null
}

function Switcher({ onClose, onOpen }: Omit<Props, 'open'>) {
  // Read on every render: one happens exactly when what is known changes.
  const { index, recents } = useKnowledge()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const results = index.quickMatch(query, recents)

  return (
    <Palette
      name="Abrir nota"
      label="Buscar nota por título"
      placeholder="Abrir nota…"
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
        onClose()
        onOpen(chosen.path)
      }}
      onClose={onClose}
      empty={
        results.length > 0
          ? null
          : query
            ? 'Ninguna nota coincide.'
            : 'Todavía no hay notas en tu cuaderno.'
      }
    >
      {(option) =>
        results.map((note, i) => (
          <div key={note.path} {...option(i)}>
            <ArtIcon name="notas" active={i === active} />
            <span className="palette-title">{note.title}</span>
            <span className="palette-detail">{note.path}</span>
          </div>
        ))
      }
    </Palette>
  )
}
