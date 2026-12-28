import {
  createContext,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import { BackendProvider } from '@/lib/backends/context'
import { FilesProvider } from '@/lib/files/context'

import { RequiresAccountProvider } from './identity'
import { WorkspaceProvider } from './workspace'

import {
  forgetVault,
  readDeviceConfig,
  rememberCloud,
  leaveRuntime,
  rememberVault,
  writeDeviceConfig,
} from './device-config'
import { descriptorFor, resolveCampusRuntime, type RuntimeCapabilities } from './resolve'
import type { FolderListing } from '@/lib/vault/http-vault-access'

import type { StartupState, VaultDescriptor } from './types'

/**
 * LOCAL-004 — the composition root.
 *
 *     RuntimeProvider  ← the only place that knows which world we are in
 *         ↓ CampusRuntime
 *     BackendProvider
 *         ↓ CampusBackend
 *     TanStack Query · components
 *
 * Everything below `BackendProvider` receives one interface and cannot tell
 * whether it is talking to a folder or to Postgres. That is the entire point:
 * the two modes reach the SAME component tree.
 */

interface RuntimeValue {
  state: StartupState
  /**
   * Choose a vault. Records it as most-recent and opens it. `create` makes the
   * one missing folder first (the suggested default).
   */
  chooseVault(vault: VaultDescriptor, options?: { create?: boolean }): Promise<void>
  /** Folders of the machine running Campus, for the picker; undefined where there is no Vault API. */
  listFolders?: (path?: string) => Promise<FolderListing>
  /** Choose Campus Cloud. An explicit choice, never an error fallback. */
  chooseCloud(): Promise<void>
  /**
   * Close the open workspace and return to the picker. Keeps the folder in the
   * recent list; only stops reopening it by itself on the next launch.
   */
  changeWorkspace(): void
  /** Drop a vault we can no longer find. Removes the ENTRY, never the folder. */
  forget(path: string): void
  /** Recent vaults on THIS device. */
  recent(): VaultDescriptor[]
  /**
   * Whether this build can open a Vault at all (false on a hosted build). The
   * picker uses it to stop offering what can only fail; it is a capability, not
   * a mode, so it says nothing about which runtime is active.
   */
  vaultAvailable: boolean
  /** Whether this build has a cloud at all; the picker offers it only then. */
  cloudAvailable: boolean
  /** Open the free demo in place (in memory, seeded). */
  startDemo(): Promise<void>
  /** Leave the demo: nothing of it is kept, and Campus starts again at `/`. */
  leaveDemo(): void
  /**
   * Leave the demo for Campus Cloud, where the account is created. Rejects
   * when this build cannot reach the cloud; the caller then just leaves.
   */
  demoToCloud(): Promise<void>
}

const RuntimeContext = createContext<RuntimeValue | null>(null)

export function RuntimeProvider({
  children,
  capabilities,
  /** What to show while startup has not answered, and when it answers "nothing". */
  fallback,
  /**
   * Called when an open workspace is closed. Anything keyed by "the current
   * workspace" and cached above this provider (a query cache) belongs to the
   * workspace being left and must not be shown in the next one.
   */
  onWorkspaceClosed,
}: {
  children: ReactNode
  capabilities: RuntimeCapabilities
  onWorkspaceClosed?: () => void
  fallback: (value: RuntimeValue) => ReactNode
}) {
  // `resolving` is the honest initial value. Starting at `needs-choice` would
  // flash the picker at a student whose vault was about to open.
  const [state, setState] = useState<StartupState>({ status: 'resolving' })

  useEffect(() => {
    let cancelled = false
    // The `catch` is not defensive noise: without it, a rejection anywhere in
    // the resolve path skips `setState` entirely and startup stays on its
    // loading indicator forever — no message, no retry, nothing to click. A
    // loading screen must never be a destination, so an unexpected failure
    // becomes the picker, which is at least somewhere the student can act.
    void Promise.resolve()
      .then(() => resolveCampusRuntime(capabilities))
      .then((next) => {
        if (!cancelled) setState(next)
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'needs-choice' })
      })
    return () => {
      cancelled = true
    }
  }, [capabilities])

  const chooseVault = useCallback(
    async (vault: VaultDescriptor, options?: { create?: boolean }) => {
      // The picker does not offer this on a hosted build, but the guard lives
      // here too: a stale tab or a hand-written call must fail with a reason
      // rather than with a network error against a server that does not exist.
      if (!capabilities.vaultAvailable) {
        throw new Error(
          'Esta versión de Campus no puede abrir una carpeta. Funciona cuando corrés Campus en tu propia computadora.',
        )
      }
      const runtime = await capabilities.openLocal(vault, options)
      // Recorded only AFTER the vault opened. Remembering first would leave a
      // broken path in the recent list for a vault that never worked.
      writeDeviceConfig(
        capabilities.store,
        rememberVault(readDeviceConfig(capabilities.store), vault),
      )
      setState({ status: 'ready', runtime })
    },
    [capabilities],
  )

  const chooseCloud = useCallback(async () => {
    const runtime = await capabilities.openCloud()
    writeDeviceConfig(capabilities.store, rememberCloud(readDeviceConfig(capabilities.store)))
    setState({ status: 'ready', runtime })
  }, [capabilities])

  const startDemo = useCallback(async () => {
    if (!capabilities.openDemo) throw new Error('Esta versión de Campus no trae la demo.')
    const runtime = await capabilities.openDemo()
    // Deliberately NOT written to the device config: the demo is never what
    // this device reopens, and the student's real workspace stays remembered.
    setState({ status: 'ready', runtime })
  }, [capabilities])

  const leaveDemo = useCallback(() => {
    if (capabilities.leaveDemo) capabilities.leaveDemo()
    else setState({ status: 'needs-choice' })
  }, [capabilities])

  const demoToCloud = useCallback(async () => {
    capabilities.closeDemo?.()
    await chooseCloud()
  }, [capabilities, chooseCloud])

  const changeWorkspace = useCallback(() => {
    writeDeviceConfig(capabilities.store, leaveRuntime(readDeviceConfig(capabilities.store)))
    setState({ status: 'needs-choice' })
  }, [capabilities])

  // Fired AFTER the closed workspace has unmounted, not inside `changeWorkspace`:
  // clearing a cache while its observers are still mounted makes them refetch
  // against the backend being left, and that answer would land in the next
  // workspace's cache.
  const wasReady = useRef(false)
  useEffect(() => {
    if (state.status === 'ready') {
      wasReady.current = true
    } else if (wasReady.current) {
      wasReady.current = false
      onWorkspaceClosed?.()
    }
  }, [state.status, onWorkspaceClosed])

  const forget = useCallback(
    (path: string) => {
      writeDeviceConfig(
        capabilities.store,
        forgetVault(readDeviceConfig(capabilities.store), path),
      )
      setState({ status: 'needs-choice' })
    },
    [capabilities],
  )

  const recent = useCallback(
    () => readDeviceConfig(capabilities.store).recentVaults,
    [capabilities],
  )

  const value: RuntimeValue = {
    state,
    chooseVault,
    chooseCloud,
    changeWorkspace,
    forget,
    recent,
    vaultAvailable: capabilities.vaultAvailable,
    cloudAvailable: capabilities.cloudAvailable ?? true,
    startDemo,
    leaveDemo,
    demoToCloud,
    listFolders: capabilities.vaultAvailable ? capabilities.listFolders : undefined,
  }

  if (state.status !== 'ready') {
    return <RuntimeContext value={value}>{fallback(value)}</RuntimeContext>
  }

  const runtime = state.runtime
  const demo = runtime.mode === 'demo'

  return (
    <RuntimeContext value={value}>
      {/* The only fact about the runtime that reaches routes, and it is a
          capability rather than an identity: LOCAL needs no account. */}
      <RequiresAccountProvider value={runtime.mode === 'cloud'}>
        <WorkspaceProvider
          value={{
            folder: runtime.mode === 'local' ? runtime.vault : null,
            vaultId: runtime.mode === 'local' ? runtime.vaultId : undefined,
            // "Cambiar de espacio" in the demo is leaving it.
            change: demo ? leaveDemo : changeWorkspace,
          }}
        >
          <BackendProvider backend={runtime.backend}>
            {/* An account's files wait for whose they are: see `AccountFiles`. */}
            <FilesProvider
              access={runtime.mode === 'cloud' ? null : runtime.access}
              place={runtime.mode === 'local' ? runtime.vault.path : null}
            >
              {children}
            </FilesProvider>
          </BackendProvider>
        </WorkspaceProvider>
      </RequiresAccountProvider>
    </RuntimeContext>
  )
}

/**
 * The runtime, for the picker and for diagnostics.
 *
 * Screens do NOT call this to branch on `mode` — they call `useBackend()`. This
 * exists for the startup surface, which is the one place that legitimately has
 * to talk about local and cloud as choices.
 */
export function useRuntime(): RuntimeValue {
  const value = use(RuntimeContext)
  if (!value) throw new Error('useRuntime debe usarse dentro de <RuntimeProvider>')
  return value
}

export { descriptorFor }
