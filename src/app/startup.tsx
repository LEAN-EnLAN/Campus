import { useEffect, useRef, useState } from 'react'

import { Backdrop, GlassFill } from '@/components/glass/glass'
import { CampusLogo } from '@/components/brand/campus-logo'
import { Button } from '@/components/ui/button'
import { CircularDotMatrix } from '@/components/ui/dot-matrix'

import { useRuntime } from '@/lib/runtime/context'
import { cloudUnreachableMessage } from '@/features/auth/auth-errors'
import { descriptorFor } from '@/lib/runtime/resolve'
import { cn } from '@/lib/utils'
import {
  browserDeviceStore,
  forgetVault,
  readDeviceConfig,
  writeDeviceConfig,
} from '@/lib/runtime/device-config'
import { vaultErrorMessage } from '@/lib/vault/error-messages'
import { moveVaultDrafts } from '@/lib/workspace/drafts'
import { moveLayout } from '@/lib/workspace/model'

import { suggestFolder, type FolderSuggestion } from './default-folder'
import { FolderPicker } from './folder-picker'

function followTo(from: string, to: string) {
  const store = browserDeviceStore()
  writeDeviceConfig(store, forgetVault(readDeviceConfig(store), from))
  moveLayout(from, to)
  moveVaultDrafts(from, to)
}

/**
 * The startup surface — the ONE place allowed to talk about local and cloud as
 * choices. Every screen below the composition root asks `useBackend()` and
 * never learns which one it got.
 *
 * This is a picker and nothing else. It does not write academic context, does
 * not seed courses, does not create default state: choosing where to work and
 * setting up a degree are different acts, and onboarding owns the second one.
 */
export function Startup() {
  const {
    state,
    chooseVault,
    chooseCloud,
    forget,
    recent,
    vaultAvailable,
    cloudAvailable,
    listFolders,
  } = useRuntime()
  const [path, setPath] = useState('')
  // `found`: looking for the folder that is not where it was.
  const [picking, setPicking] = useState<'other' | 'found' | null>(null)
  // Where Campus can offer to keep things without asking: known once the server
  // has said where the student's top folder is. Without it the typed path is the
  // only way in, so that field starts open.
  const [suggestion, setSuggestion] = useState<FolderSuggestion | null>(null)
  const [typing, setTyping] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cloudError, setCloudError] = useState<string | null>(null)
  const pathInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (typing) pathInput.current?.focus()
  }, [typing])

  // The suggestion needs a look at the top folder; a failure only means there is
  // no one-click folder, and the picker (which reports its own failure) remains.
  useEffect(() => {
    if (!vaultAvailable || !listFolders) return
    let cancelled = false
    listFolders().then(
      (top) => {
        if (cancelled) return
        setSuggestion(suggestFolder(top))
      },
      () => undefined,
    )
    return () => {
      cancelled = true
    }
  }, [vaultAvailable, listFolders])

  // Still looking. NOT the same as "nothing configured": showing the picker
  // here would flash it at a student whose vault is about to open, and teach
  // them their setup was lost.
  if (state.status === 'resolving') {
    return (
      <main className="blue-startup grid min-h-dvh w-full place-items-center p-6">
        {/* `role="status"` on the wrapper, not the dots: the sentence is what
            carries the meaning, and it is announced once when it appears. */}
        <div role="status" className="flex flex-col items-center gap-4">
          <CircularDotMatrix size={56} dotSize={6} />
          <p className="text-ink-muted text-sm">
            {vaultAvailable ? 'Buscando tu carpeta…' : 'Cargando…'}
          </p>
        </div>
      </main>
    )
  }

  const missing = state.status === 'vault-missing' ? state.vault.path : null

  const open = async (target: string, options?: { create?: boolean; found?: boolean }) => {
    setBusy(true)
    setError(null)
    try {
      await chooseVault(descriptorFor(target), options?.create ? { create: true } : undefined)
      // The folder that was missing is this one, somewhere else: what this device knew
      // about it (its place in Recientes, open tabs, text that was not saved) comes along.
      if (options?.found && missing !== null && missing !== target) followTo(missing, target)
    } catch (cause) {
      // A Spanish sentence chosen by the error's CODE: which mistake it was
      // (no such folder, a file, outside the allowed folders, no permission).
      // The server's own text is English and never reaches the student.
      setError(vaultErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  // Campus Cloud is a choice that can fail on its own terms, and the failure
  // has to say whose it is: no connection is the student's to fix, a silent
  // service is not. (The Vault form above keeps its own error.)
  const startCloud = async () => {
    setBusy(true)
    setCloudError(null)
    try {
      await chooseCloud()
    } catch {
      setCloudError(cloudUnreachableMessage(navigator.onLine))
    } finally {
      setBusy(false)
    }
  }

  // A hosted build has no folder API, so keeping things on this computer is not a
  // choice here: offering it would only ever end in an error. Cloud is the
  // primary action, and one sentence says where the local option does work. The
  // decision was made once, in the composition root — this branch only renders it.
  if (!vaultAvailable) {
    return (
      <main className="blue-startup min-h-dvh w-full">
        <div className="blue-startup-content mx-auto grid min-h-dvh w-full max-w-xl content-center gap-8 p-6">
          <header className="space-y-2">
            <h1>
              <CampusLogo wordmark />
            </h1>
            <p className="text-ink-muted">Entrá con tu cuenta para trabajar.</p>
          </header>

          <section aria-labelledby="startup-cloud" className="space-y-3">
            <h2 id="startup-cloud" className="font-medium">
              En la nube
            </h2>
            <Button
              type="button"
              variant="primary"
              size="lg"
              disabled={busy}
              onClick={() => void startCloud()}
            >
              Entrar o crear cuenta
            </Button>
            {cloudError ? (
              <p className="text-danger text-sm" role="alert">
                {cloudError}
              </p>
            ) : null}
          </section>

          <p className="text-ink-muted text-center text-sm">
            <a href="/demo" className="text-accent-ink underline underline-offset-4">
              Probar la demo sin cuenta
            </a>
          </p>
        </div>
      </main>
    )
  }

  // The typed path is the shortcut: closed behind a button while the picker is
  // there to do the job, and the only way in when it is not.
  const typedOpen = typing || !listFolders
  // Written the way the machine that runs Campus writes paths, never a Linux one on Windows.
  const placeholder = suggestion?.path ?? 'Pegá la ruta de tu carpeta'

  return (
    <main className="blue-startup min-h-dvh w-full">
      <Backdrop full />
      <div className="blue-startup-content mx-auto grid min-h-dvh w-full max-w-3xl grid-cols-1 content-center gap-8 p-6">
        <header>
          <CampusLogo wordmark className="text-xl" />
          <h1 className="display">
            {cloudAvailable
              ? '¿Dónde guardamos tu carrera?'
              : 'Tu carrera, en una carpeta tuya'}
          </h1>
        </header>

        {state.status === 'vault-unavailable' && (
          <section className="empty-pane space-y-3 p-5" role="alert">
            {/* Deliberately NOT "no lo encontramos": the folder may be exactly
              where it always was. Saying what actually happened is the only way
              the student can tell "reopen it" from "go find it". */}
            <h2 className="font-medium">No pudimos abrir «{state.vault.name}»</h2>
            <p className="text-ink-muted text-sm">
              La carpeta <code className="text-xs wrap-anywhere">{state.vault.path}</code> sigue
              anotada, pero el intento falló: {state.reason}. Tus notas no se tocaron.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => void open(state.vault.path)}>
                Reintentar
              </Button>
              <Button variant="ghost" onClick={() => forget(state.vault.path)}>
                Quitar de recientes
              </Button>
            </div>
          </section>
        )}

        {state.status === 'vault-missing' && (
          <section className="empty-pane space-y-3 p-5" role="alert">
            {/* Named, because the student had a working setup and is owed an
              explanation rather than a blank first-run screen. */}
            <h2 className="font-medium">No encontramos «{state.vault.name}»</h2>
            <p className="text-ink-muted text-sm">
              Ya no está en <code className="text-xs wrap-anywhere">{state.vault.path}</code>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                disabled={busy}
                onClick={() => (listFolders ? setPicking('found') : pathInput.current?.focus())}
              >
                Mostrar dónde está
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => forget(state.vault.path)}>
                Quitar de recientes
              </Button>
            </div>
          </section>
        )}

        {recent().length > 0 && (
          <section aria-labelledby="startup-recent" className="space-y-2">
            <h2 id="startup-recent" className="font-medium">
              Recientes
            </h2>
            <ul className="empty-pane p-1.5">
              {recent().map((vault) => (
                <li key={vault.path} className="flex items-center justify-between gap-2">
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void open(vault.path)}
                    className="text-ink min-w-0 flex-1 justify-start"
                  >
                    <span className="truncate">{vault.name}</span>
                  </Button>
                  <Button
                    variant="ghost"
                    aria-label={`Quitar ${vault.name}`}
                    onClick={() => forget(vault.path)}
                  >
                    Quitar
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div
          className={cn(
            'grid gap-4',
            cloudAvailable ? 'sm:grid-cols-2' : 'mx-auto w-full max-w-md',
            // The room the error line will take, kept outside the card: see below.
            !error && 'pb-8',
          )}
        >
          {cloudAvailable ? (
            <section aria-labelledby="startup-cloud" className="blue-startup-option glass">
              <GlassFill />
              <p className="blue-startup-step">Recomendado</p>
              <h2 id="startup-cloud" className="display">
                En la nube
              </h2>
              <p className="text-ink-muted text-sm">En la compu y en el celu, con tu mail.</p>
              <div>
                <Button
                  type="button"
                  variant="primary"
                  disabled={busy}
                  onClick={() => void startCloud()}
                >
                  Entrar o crear cuenta
                </Button>
              </div>
              {cloudError ? (
                <p className="text-danger text-sm" role="alert">
                  {cloudError}
                </p>
              ) : null}
            </section>
          ) : null}
          <section aria-labelledby="startup-local" className="blue-startup-option glass">
            <GlassFill />
            <h2 id="startup-local" className="display">
              {cloudAvailable ? 'Solo en esta computadora, sin cuenta' : 'En esta computadora'}
            </h2>
            <p className="text-ink-muted text-sm">
              Archivos en una carpeta tuya. Sin cuenta y sin internet.
            </p>

            {suggestion ? (
              <p className="text-sm">
                Carpeta: <code className="text-xs">{suggestion.label}</code>
                <span className="text-ink-muted block text-xs">Si no existe, la creamos.</span>
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              {suggestion ? (
                <Button
                  type="button"
                  variant={cloudAvailable ? 'secondary' : 'primary'}
                  disabled={busy}
                  onClick={() => void open(suggestion.path, { create: true })}
                >
                  Usar esta carpeta
                </Button>
              ) : null}
              {listFolders ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setPicking('other')}
                >
                  Elegir otra carpeta…
                </Button>
              ) : null}
            </div>

            {listFolders ? (
              <button
                type="button"
                aria-expanded={typedOpen}
                aria-controls="vault-path-form"
                onClick={() => setTyping((v) => !v)}
                className="text-ink-muted hover:text-ink self-start text-sm underline underline-offset-4"
              >
                Escribir la ruta a mano
              </button>
            ) : null}

            {typedOpen ? (
              <form
                id="vault-path-form"
                className="flex gap-2"
                aria-busy={busy}
                onSubmit={(event) => {
                  event.preventDefault()
                  if (!busy && path.trim().length > 0) void open(path.trim())
                }}
              >
                <label className="sr-only" htmlFor="vault-path">
                  Ruta de la carpeta
                </label>
                <input
                  id="vault-path"
                  ref={pathInput}
                  autoComplete="off"
                  spellCheck={false}
                  value={path}
                  onChange={(e) => {
                    setPath(e.target.value)
                    // The error was about the OLD text; left under a new one it
                    // reads as if the new path had failed too.
                    setError(null)
                  }}
                  placeholder={placeholder}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'vault-path-error' : undefined}
                  className="flex-1"
                />
                <Button type="submit" disabled={busy || path.trim().length === 0}>
                  Abrir
                </Button>
              </form>
            ) : null}

            {/* Always in the page. The card is vertically centred, so an error that
              ADDED a line moved everything up: its line is reserved under the card,
              where it does not read as a hole. It only becomes role="alert" while there is a sentence, so the
              page never carries an empty alert next to another one (the Cloud
              section's); an alert inserted with its text is announced on insertion.
              One line for every way of choosing a folder. */}
            <p
              id="vault-path-error"
              role={error ? 'alert' : undefined}
              className="text-danger text-sm empty:hidden"
            >
              {error}
            </p>
          </section>
        </div>

        <p className="text-ink-muted -mt-4 text-center text-sm">
          <a href="/demo" className="text-accent-ink underline underline-offset-4">
            Probar la demo sin cuenta
          </a>
        </p>

        {picking && listFolders ? (
          <FolderPicker
            listFolders={listFolders}
            onClose={() => setPicking(null)}
            onChoose={(chosen) => {
              setPicking(null)
              void open(chosen, { found: picking === 'found' })
            }}
          />
        ) : null}
      </div>
    </main>
  )
}
