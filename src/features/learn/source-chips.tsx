import { useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'
import { sourceGroups } from '@/domain/source-groups'
import type { SourceFile, SourcesState } from '@/lib/sources/client'

import { lookWithin } from './use-sources'

const PROBLEM: Record<NonNullable<SourceFile['problem']>, string> = {
  unreadable: 'No se pudo abrir',
  too_big: 'Pesa demasiado',
  empty: 'No tiene texto',
  unsupported: 'Se lee en la app para Mac',
}

/** What can be asked: every folder with something in it. None chosen is all of them. */
export function SourceChips({
  state,
  within,
}: {
  state: SourcesState
  within: readonly string[]
}) {
  const [open, setOpen] = useState(false)
  const title = useId()
  const groups = sourceGroups(state.files)
  const failed = state.files.filter((file) => file.problem && file.problem !== 'empty')
  const chosen = (paths: readonly string[]) => paths.every((path) => within.includes(path))

  return (
    <div className="sources">
      <p role="status" className="sources-status">
        {state.reading && state.total > 0 ? (
          <>
            <span aria-hidden="true" className="lesson-pulse" />
            Leyendo tu carpeta: {state.done} de {state.total}
          </>
        ) : !state.reading && groups.length === 0 ? (
          'Tu carpeta todavía no tiene apuntes, PDF ni fotos.'
        ) : null}
      </p>
      {groups.length > 0 ? (
        <div className="examples" role="group" aria-label="Dónde buscar">
          {groups.map(({ name, paths, files }) => (
            <button
              key={paths[0]}
              type="button"
              aria-pressed={chosen(paths)}
              onClick={() =>
                lookWithin(
                  chosen(paths)
                    ? within.filter((path) => !paths.includes(path))
                    : [...within, ...paths],
                )
              }
            >
              {name} <span className="sources-count">{files}</span>
            </button>
          ))}
        </div>
      ) : null}
      {failed.length > 0 ? (
        <>
          <button type="button" className="quiet-link" onClick={() => setOpen(true)}>
            {failed.length === 1 ? '1 archivo sin leer' : `${failed.length} archivos sin leer`}
          </button>
          <Modal open={open} onClose={() => setOpen(false)} labelledBy={title}>
            <div className="source-card">
              <h2 id={title}>Sin leer</h2>
              <ul>
                {failed.map((file) => (
                  <li key={file.path}>
                    <strong>{file.path}</strong>
                    <span>{PROBLEM[file.problem!] ?? PROBLEM.unreadable}</span>
                  </li>
                ))}
              </ul>
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Listo
              </Button>
            </div>
          </Modal>
        </>
      ) : null}
    </div>
  )
}
