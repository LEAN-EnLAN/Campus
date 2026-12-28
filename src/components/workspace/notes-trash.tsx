import { useQuery } from '@tanstack/react-query'
import { Folder } from 'lucide-react'
import { useId, useState } from 'react'

import { ErrorState, LoadingRows } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { Modal, ModalHeader } from '@/components/ui/modal'
import { studyDayOf } from '@/domain/study-plan'
import { useFiles } from '@/lib/files/context'
import { vaultErrorMessage } from '@/lib/files/errors'
import { readTrash, type TrashedThing } from '@/lib/files/trash'

import { fileIcon } from './file-icon'
import { folderOf, shownName } from './note-name'

const dayAndMonth = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long' })
const DAY_MS = 24 * 60 * 60 * 1000

function when(at: number, now = new Date()): string {
  const day = studyDayOf(new Date(at))
  if (day === studyDayOf(now)) return 'Hoy'
  if (day === studyDayOf(new Date(now.getTime() - DAY_MS))) return 'Ayer'
  return dayAndMonth.format(at)
}

/** What was thrown away, each thing with the way back to where it was. */
export function NotesTrash({
  open,
  onClose,
  onRestore,
  onOpen,
}: {
  open: boolean
  onClose: () => void
  /** Resolves with where it is now. */
  onRestore: (thing: TrashedThing) => Promise<string>
  onOpen: (path: string) => void
}) {
  const titleId = useId()
  return (
    <Modal open={open} onClose={onClose} labelledBy={titleId}>
      <div className="grid gap-4 p-4 sm:p-6">
        <ModalHeader titleId={titleId} title="Papelera" onClose={onClose} />
        <Things onRestore={onRestore} onOpen={onOpen} />
      </div>
    </Modal>
  )
}

function Things({
  onRestore,
  onOpen,
}: {
  onRestore: (thing: TrashedThing) => Promise<string>
  onOpen: (path: string) => void
}) {
  const files = useFiles()
  const trash = useQuery({
    queryKey: ['vault', 'trash'],
    enabled: files !== null,
    queryFn: () => readTrash(files!),
    // Something may have gone in since it was last open.
    gcTime: 0,
    staleTime: 0,
  })
  /** Where each thing that came back is. Its row stays, so nothing moves under the hand. */
  const [back, setBack] = useState<ReadonlyMap<string, string>>(new Map())
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  if (trash.isLoading) return <LoadingRows rows={3} />
  if (trash.error && !trash.data)
    return (
      <ErrorState
        quiet
        title="No pudimos leer la papelera"
        error={trash.error}
        onRetry={() => void trash.refetch()}
      />
    )
  const things = trash.data ?? []
  if (things.length === 0) return <p className="text-ink-muted pb-2 text-sm">Está vacía.</p>

  async function restore(thing: TrashedThing) {
    setBusy(thing.place)
    setProblem(null)
    try {
      const path = await onRestore(thing)
      setBack((was) => new Map(was).set(thing.place, path))
    } catch (cause) {
      setProblem(vaultErrorMessage(cause))
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <ul className="trash">
        {things.map((thing) => {
          const isFolder = thing.kind === 'dir'
          const Icon = isFolder ? Folder : fileIcon(thing.from)
          const name = shownName(thing.from)
          const folder = folderOf(thing.from)
          const path = back.get(thing.place)
          return (
            <li key={thing.place}>
              <Icon aria-hidden="true" />
              <span>
                <strong className="truncate">{name}</strong>
                <span className="truncate">
                  {[when(thing.at), folder].filter(Boolean).join(' · ')}
                </span>
              </span>
              {path === undefined ? (
                <Button
                  size="sm"
                  aria-label={`Restaurar ${name}`}
                  disabled={busy !== null}
                  onClick={() => void restore(thing)}
                >
                  Restaurar
                </Button>
              ) : isFolder ? (
                <Button size="sm" variant="ghost" disabled>
                  Restaurada
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  aria-label={`Abrir ${name}`}
                  onClick={() => onOpen(path)}
                >
                  Abrir
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      {problem ? (
        <p role="alert" className="text-danger text-sm font-medium">
          {problem}
        </p>
      ) : null}
    </>
  )
}
