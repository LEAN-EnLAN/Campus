import { ChevronRight } from 'lucide-react'
import { useState } from 'react'

import { useKnowledge } from '@/lib/knowledge/provider'

/**
 * Linked mentions for the active note — collapsed by default at the bottom of
 * the pane, because backlinks answer "who talks about this?" and that question
 * comes AFTER writing, not during it.
 *
 * Each mention shows its source and the line where the link lives; clicking
 * navigates. Zero mentions is a real state with its own sentence, not an empty
 * box.
 */
export function BacklinksPanel({
  path,
  onOpen,
}: {
  path: string
  onOpen: (path: string) => void
}) {
  const { index, version } = useKnowledge()
  const [open, setOpen] = useState(false)
  void version

  const backlinks = index.backlinks(path)

  return (
    <div className="note-mentions">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
        <ChevronRight aria-hidden="true" />
        <span>Menciones ({backlinks.length})</span>
      </button>
      {open && (
        <ul>
          {backlinks.length === 0 && (
            <li>
              <p>Ninguna otra nota enlaza a esta todavía.</p>
            </li>
          )}
          {backlinks.map((b) => (
            <li key={`${b.sourcePath}`}>
              <button type="button" onClick={() => onOpen(b.sourcePath)}>
                <strong>{b.sourceTitle}</strong>
                <small>{b.snippet}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
