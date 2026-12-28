import { studyDayOf } from '@/domain/study-plan'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { loadPortableCatalog, type PortableCatalog } from '@/lib/backends/local/catalog'
import { LocalBackend } from '@/lib/backends/local/local-backend'
import { createCloudFiles } from '@/lib/backends/cloud-files'
import { createSupabaseBackend } from '@/lib/backends/supabase-backend'
import { isVaultAvailable, type BuildEnv } from '@/lib/runtime/build-flags'
import { browserDeviceStore } from '@/lib/runtime/device-config'
import type { RuntimeCapabilities } from '@/lib/runtime/resolve'
import { seedDemo } from '@/lib/demo/seed'
import { bringPlan, broughtPlan } from '@/lib/demo/brought-plan'
import { fillNotebook } from '@/lib/demo/notebook'
import { clearDemoSession, demoRequested, markDemoSession } from '@/lib/demo/session'
import { VaultError } from '@/lib/vault/errors'
import { memoryVaultAccess } from '@/lib/vault/memory-vault-access'
import {
  httpVaultAccess,
  listVaultFolders,
  openVaultSession,
  vaultExists,
} from '@/lib/vault/http-vault-access'

import { vaultRenewed } from '@/lib/vault/session-ids'
import type { VaultAccess } from '@/lib/vault/vault-access'

import { fetchCatalogFile } from './catalog-fetch'
import { vaultToken, withVaultToken } from './vault-token'

/**
 * Everything the composition root needs to resolve a runtime, assembled here.
 *
 * `main.tsx` asks for this and nothing else. If it started assembling a
 * `LocalBackend` from a vault, a repository and a catalog itself, the knowledge
 * of how a local runtime is built would live in the entry point — and the next
 * place that needs one would copy it.
 */

declare global {
  interface Window {
    /** Injected by the dev plugin. Per process, never persisted. */
    __CAMPUS_VAULT_TOKEN__?: string
  }
}

/** The catalog is read once per session: it is immutable reference data. */
let catalogPromise: Promise<PortableCatalog> | null = null

function catalog(): Promise<PortableCatalog> {
  catalogPromise ??= loadPortableCatalog('/academic-catalog', {
    readFile: (path) => fetchCatalogFile(path),
    readDir: async () => {
      // The bundled catalog ships a manifest rather than a directory listing:
      // a browser cannot list a directory, and inventing an endpoint that could
      // would be a filesystem API by another name.
      return JSON.parse(await fetchCatalogFile('/academic-catalog/curricula.json')) as string[]
    },
  })
  return catalogPromise
}

export function resolveRuntimeCapabilities(
  env: BuildEnv = import.meta.env,
): RuntimeCapabilities {
  const baseUrl = window.location.origin

  /** Open a folder, and open the same one again by itself if the server restarts. */
  const openFolder = async (
    path: string,
    options?: { create?: boolean },
  ): Promise<{ id: string; name: string; access: VaultAccess }> => {
    const first = await withVaultToken((token) =>
      openVaultSession(baseUrl, token, path, options),
    )
    // There is NO repository on this side. Client-side path checks are
    // theatre — a compromised page skips them — so the only authority is the
    // one behind the wire, and duplicating it would create a second boundary
    // that eventually disagrees with the first.
    const access = httpVaultAccess({
      vaultId: first.id,
      token: vaultToken(),
      baseUrl,
      reopen: async () => {
        // Never with `create`: a folder that went away is not remade empty.
        const again = await withVaultToken((token) => openVaultSession(baseUrl, token, path))
        vaultRenewed(first.id, again.id)
        return { vaultId: again.id, token: vaultToken() }
      },
    })
    return { ...first, access }
  }

  return {
    // The one place the build flag is read; everything else is told.
    vaultAvailable: isVaultAvailable(env),
    cloudAvailable: supabaseConfigured,

    store: browserDeviceStore(),

    vaultExists: async (path) => {
      if (await vaultExists(baseUrl, vaultToken(), path)) return true
      // `exists` answers false for a folder that is gone and for one outside the
      // allowed roots alike (it must not be an oracle for the disk). Telling a
      // student "it moved" about a folder that is merely not allowed sends them
      // hunting for the wrong problem, so ask `open`: its refusal carries the
      // code, and only a plain "not found" stays a missing vault.
      try {
        await withVaultToken((token) => openVaultSession(baseUrl, token, path))
        return true
      } catch (cause) {
        if (cause instanceof VaultError && cause.code !== 'folder_not_found') throw cause
        return false
      }
    },

    listFolders: (path) => withVaultToken((token) => listVaultFolders(baseUrl, token, path)),

    openLocal: async (vault, options) => {
      const session = await openFolder(vault.path, options)
      // The chain, assembled in one place and in one direction:
      //   HttpVaultAccess → HTTP → VaultRepository → NodeFileSystem
      return {
        mode: 'local',
        vault: { ...vault, name: session.name },
        backend: new LocalBackend(session.access, await catalog()),
        // The SAME instance the backend uses: one session, one capability.
        access: session.access,
        vaultId: session.id,
      }
    },

    cloudSession: async () => {
      const { data } = await supabase.auth.getSession()
      return data.session !== null
    },

    openCloud: async () => {
      // A build without the cloud's values can still run the demo; it must not
      // then pretend it can open the cloud.
      if (!supabaseConfigured)
        throw new Error('Esta versión de Campus no tiene la nube configurada.')
      return { mode: 'cloud', backend: createSupabaseBackend(), filesOf: createCloudFiles }
    },

    openCopyFolder: async (path) => (await openFolder(path, { create: true })).access,

    demoRequested: demoRequested(),

    loginRequested: window.location.pathname === '/login',

    openDemo: async () => {
      // The SAME LocalBackend a folder gets, over files that live in this tab.
      const access = memoryVaultAccess()
      const backend = new LocalBackend(access, await catalog())
      const now = new Date()
      await seedDemo(backend, now, broughtPlan(studyDayOf(now)))
      await fillNotebook(access)
      markDemoSession()
      return { mode: 'demo', backend, access }
    },

    // Into an account: the plan made on the public page goes along (see Hoy's first run).
    closeDemo: clearDemoSession,

    leaveDemo: () => {
      clearDemoSession()
      bringPlan(null)
      // A full load, not a route change: the in-memory demo must not survive
      // into whatever this device opens next.
      window.location.assign('/')
    },
  }
}
