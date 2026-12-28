import { useNavigate } from '@tanstack/react-router'
import { useId, useMemo, useState, type ReactNode } from 'react'

import { useToast } from '@/components/toast'
import { Button, buttonVariants } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'
import { isWeb, sourceName, splitCitations } from '@/domain/citations'
import { RichText } from '@/features/assistant/rich-text'
import { useWorkspace } from '@/lib/runtime/workspace'
import { openSource, type Passage } from '@/lib/sources/client'

const isNote = (path: string) => !isWeb(path) && /\.(md|markdown|txt)$/i.test(path)

export const nameOf = (passage: Passage) => passage.title ?? sourceName(passage.path)
export const detailOf = ({ path, page, heading }: Passage) =>
  page ? `Página ${page}` : (heading ?? (isNote(path) ? 'Nota' : 'Documento'))
const placeOf = (passage: Passage) =>
  `${nameOf(passage)}${passage.page ? `, página ${passage.page}` : ''}`

export interface Shown {
  passage: Passage
  anchor: DOMRect
}

/** Text with its `[2]` turned into something to press. */
export function useCitedWords(
  passages: readonly Passage[],
  onSource: (passage: Passage, anchor: DOMRect) => void,
) {
  const given = passages.length
  return useMemo(
    () =>
      function Words(text: string): ReactNode {
        return splitCitations(text, given).map((part, i) =>
          typeof part === 'string' ? (
            part
          ) : (
            <span key={i} className="cites">
              {part.sources.map((n) => (
                <button
                  key={n}
                  type="button"
                  className="cite"
                  aria-label={`Fuente ${n}: ${placeOf(passages[n - 1]!)}`}
                  onClick={(event) =>
                    onSource(passages[n - 1]!, event.currentTarget.getBoundingClientRect())
                  }
                >
                  {n}
                </button>
              ))}
            </span>
          ),
        )
      },
    // The passages only grow, and a number always means the same one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [given],
  )
}

/** The words an answer leans on, beside the number that was pressed. */
export function SourceCard({ shown, onClose }: { shown: Shown | null; onClose: () => void }) {
  const { vaultId } = useWorkspace()
  const navigate = useNavigate()
  const toast = useToast()
  const title = useId()
  // What it said stays while it leaves.
  const [kept, setKept] = useState(shown)
  if (shown && shown !== kept) setKept(shown)
  if (!kept) return null
  const { passage, anchor } = kept
  const note = isNote(passage.path)

  async function open() {
    if (note) return void navigate({ to: '/vault', search: { note: passage.path } })
    if (!vaultId || !(await openSource(vaultId, passage.path)))
      toast.show({ tone: 'error', message: 'No pudimos abrir el documento.' })
  }

  return (
    <Modal
      open={shown !== null}
      onClose={onClose}
      labelledBy={title}
      anchor={anchor}
      className="sm:max-w-md"
    >
      <div className="source-card">
        <h2 id={title}>{nameOf(passage)}</h2>
        <p>
          {[passage.page ? `Página ${passage.page}` : null, passage.heading]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <blockquote>
          {note ? <RichText text={passage.text} /> : <p>{passage.text}</p>}
        </blockquote>
        {isWeb(passage.path) ? (
          <a
            href={passage.path}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: 'secondary' })}
          >
            Abrir la fuente
          </a>
        ) : (
          <Button variant="secondary" onClick={() => void open()}>
            {note ? 'Abrir la nota' : 'Abrir el documento'}
          </Button>
        )}
      </div>
    </Modal>
  )
}
