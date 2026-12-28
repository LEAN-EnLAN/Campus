import { useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import { useLocalCopy, type LocalCopyValue } from '@/lib/runtime/local-copy'

import { SettingsRow } from './settings-ui'

function statusLine(copy: LocalCopyValue): string | null {
  if (copy.status === 'copying') return 'Copiando…'
  if (copy.status === 'error') return copy.error ?? 'No pudimos copiar. Probá de nuevo.'
  if (copy.lastCopiedAt) {
    const time = copy.lastCopiedAt.toLocaleTimeString('es-AR', {
      hour: '2-digit',
      minute: '2-digit',
    })
    return `Copiado a las ${time}`
  }
  return null
}

/**
 * Ajustes → "Copia en esta computadora". Renders nothing where a local copy
 * does not apply (a local workspace, the demo, a build without folder access).
 */
export function LocalCopySection() {
  const copy = useLocalCopy()
  const [busy, setBusy] = useState(false)
  if (!copy) return null

  const on = copy.enabled === true
  // Turning it on can fail too, and then it is still off.
  const line = on || copy.status === 'error' ? statusLine(copy) : null

  async function turnOn() {
    if (!copy) return
    setBusy(true)
    try {
      await copy.enable()
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingsRow label="Copia en esta computadora">
      {on && copy.folder ? (
        <p className="settings-value" title={copy.folder}>
          {copy.folder.split(/[\\/]/).filter(Boolean).at(-1)}
        </p>
      ) : null}
      {on ? (
        <>
          <Button variant="ghost" onClick={copy.disable}>
            Dejar
          </Button>
          <Button
            variant="secondary"
            onClick={() => void copy.copyNow()}
            disabled={copy.status === 'copying'}
          >
            Copiar ahora
          </Button>
        </>
      ) : (
        <Button variant="secondary" onClick={() => void turnOn()} disabled={busy}>
          Activar
        </Button>
      )}
      <p
        aria-live="polite"
        className={copy.status === 'error' ? 'settings-error' : 'settings-done'}
      >
        {line}
      </p>
    </SettingsRow>
  )
}

/**
 * The once-per-device question, after signing in to the cloud on a computer
 * that can keep a folder. Answered either way, it does not come back here;
 * Ajustes can change it later.
 */
export function LocalCopyPrompt() {
  const copy = useLocalCopy()
  const titleId = useId()
  const [busy, setBusy] = useState(false)
  if (!copy?.shouldAsk) return null

  async function accept() {
    if (!copy) return
    setBusy(true)
    try {
      await copy.enable()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="campus-blue">
      <aside
        aria-labelledby={titleId}
        className="border-rule bg-paper-elevated text-ink flex flex-wrap items-center gap-3 border-b px-4 py-3 text-sm"
      >
        <div className="min-w-0 flex-1 basis-64">
          <h2 id={titleId} className="font-medium">
            ¿Guardar también una copia en esta computadora?
          </h2>
          <p className="text-ink-muted text-xs">
            Lo que cambies en esa carpeta no vuelve a la nube.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={copy.disable} disabled={busy}>
            No, solo en la nube
          </Button>
          <Button variant="primary" size="sm" onClick={() => void accept()} disabled={busy}>
            Sí, guardar una copia
          </Button>
        </div>
      </aside>
    </div>
  )
}
