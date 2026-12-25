import { vaultErrorMessage } from '@/lib/vault/error-messages'
import { VaultError } from '@/lib/vault/errors'
import type { FolderListing } from '@/lib/vault/http-vault-access'
import type { VaultAccess } from '@/lib/vault/vault-access'

import {
  readDeviceConfig,
  rememberCloud,
  writeDeviceConfig,
  type DeviceStore,
} from './device-config'
import type { CampusRuntime, StartupState, VaultDescriptor } from './types'

/**
 * LOCAL-004 — the ONE place a runtime is chosen.
 *
 * Everything downstream receives an already-decided `CampusRuntime`. If a second
 * place learns how to pick one, this stops being a decision and becomes a
 * convention, and conventions are what leave `if (mode === 'local')` scattered
 * across routes three weeks later.
 *
 * Deliberately pure of React, of Supabase and of the filesystem: it asks
 * questions through injected capabilities and returns a state. That is what
 * makes every branch below testable without a browser.
 */

export interface RuntimeCapabilities {
  /**
   * Can this build reach a Vault API at all? False on a hosted (static) build,
   * where the Vite plugin that serves it does not exist. Decided once, at the
   * composition root; nothing below asks the environment again.
   */
  vaultAvailable: boolean
  /**
   * Was this build given a cloud to talk to? False on a build made without the
   * cloud's address (your own computer, no account). Absent means yes.
   */
  cloudAvailable?: boolean
  /** Device-scoped preferences: recent vaults, last runtime. */
  store: DeviceStore
  /** Is this vault still on disk, and does it look like a vault? */
  vaultExists(path: string): Promise<boolean>
  /**
   * Build the local runtime for a vault that has already been verified.
   * `create` makes the one missing folder the path names (the first-run
   * "use the suggested folder"); the server still decides whether it may.
   */
  openLocal(vault: VaultDescriptor, options?: { create?: boolean }): Promise<CampusRuntime>
  /**
   * The folders inside a folder on the machine that runs Campus, for the folder
   * picker. Absent where the build has no Vault API to ask.
   */
  listFolders?(path?: string): Promise<FolderListing>
  /** Is there a usable cloud session right now? */
  cloudSession(): Promise<boolean>
  /** Build the cloud runtime. */
  openCloud(): Promise<CampusRuntime>
  /**
   * Did the student ask for the demo (`/demo`, or a reload inside it)? Read
   * once at the composition root, like the build flag.
   */
  demoRequested?: boolean
  /**
   * Did the visitor open `/login` itself? That is the cloud, asked for by name:
   * when nothing remembered would open, it opens the cloud instead of the
   * picker (or the public landing a hosted build shows in its place).
   */
  loginRequested?: boolean
  /** Build a fresh demo runtime: in memory, seeded, no account. */
  openDemo?(): Promise<CampusRuntime>
  /** Forget the demo for this tab, so the next load resolves as usual. */
  closeDemo?(): void
  /** Leave the demo for good: forget it and reload at `/`. */
  leaveDemo?(): void
  /**
   * Open (creating it if it is the one missing folder) a folder to keep the
   * per-device copy of a cloud workspace in. Absent where there is no Vault API.
   */
  openCopyFolder?(path: string): Promise<VaultAccess>
}

/**
 * Decide what startup should show.
 *
 * The order encodes a claim: a student who last used a vault gets their vault,
 * even if a cloud session also happens to be valid. Reopening the cloud because
 * a token was still fresh would silently move someone off their own files.
 */
export async function resolveCampusRuntime(caps: RuntimeCapabilities): Promise<StartupState> {
  // The demo outranks whatever this device remembers: whoever opened `/demo`
  // asked for exactly that, and the demo never touches the device config, so
  // their real workspace is still there when they leave.
  if (caps.demoRequested && caps.openDemo) {
    return { status: 'ready', runtime: await caps.openDemo() }
  }

  const remembered = await resolveRemembered(caps)

  // `/login` only answers what the device left open. A remembered vault still
  // wins (see above); a cloud that cannot be reached leaves the picker, which
  // already explains that case.
  if (remembered.status === 'needs-choice' && caps.loginRequested) {
    let runtime: CampusRuntime
    try {
      runtime = await caps.openCloud()
    } catch {
      return remembered
    }
    // Remembered like the picker's own cloud choice, so the reload after
    // signing in lands in the cloud and not back on the picker.
    writeDeviceConfig(caps.store, rememberCloud(readDeviceConfig(caps.store)))
    return { status: 'ready', runtime }
  }
  return remembered
}

async function resolveRemembered(caps: RuntimeCapabilities): Promise<StartupState> {
  const config = readDeviceConfig(caps.store)
  const last = config.lastRuntime

  if (last?.mode === 'local' && !caps.vaultAvailable) {
    // This device remembered a vault, but this build cannot serve one. Probing
    // would only produce `vault-unavailable` — an alert about a folder that is
    // fine — so it is the plain picker. The memory stays in the device config:
    // the same browser profile may well run Campus locally tomorrow.
    return { status: 'needs-choice' }
  }

  if (last?.mode === 'local') {
    const remembered =
      config.recentVaults.find((v) => v.path === last.path) ?? descriptorFor(last.path)

    // Every capability here crosses a boundary — an HTTP call to the vault API,
    // a filesystem open — and any of them can fail for reasons that have
    // nothing to do with the student. A rejection would propagate out of this
    // function, past the provider's `.then`, and leave startup on its loading
    // screen with no way forward. So the failure becomes an ANSWER.
    let exists: boolean
    try {
      exists = await caps.vaultExists(last.path)
    } catch (cause) {
      return { status: 'vault-unavailable', vault: remembered, reason: reasonOf(cause) }
    }

    if (!exists) {
      // The folder moved, the drive is unplugged, the student renamed it. This
      // is NOT "nothing configured", and it is emphatically not a reason to
      // create a folder or to send them to login: their notes exist somewhere,
      // and the only honest move is to say so and let them point at it.
      return { status: 'vault-missing', vault: remembered }
    }

    try {
      return { status: 'ready', runtime: await caps.openLocal(remembered) }
    } catch (cause) {
      return { status: 'vault-unavailable', vault: remembered, reason: reasonOf(cause) }
    }
  }

  if (last?.mode === 'cloud') {
    // An expired cloud session is the one case where login IS the answer — but
    // the picker owns that decision, not this function, so it reports the same
    // "nothing usable" state and lets the student choose again. An unreachable
    // cloud lands in the same place: there is nothing to explain that choosing
    // again does not already offer.
    try {
      if (await caps.cloudSession()) {
        return { status: 'ready', runtime: await caps.openCloud() }
      }
    } catch {
      return { status: 'needs-choice' }
    }
    return { status: 'needs-choice' }
  }

  return { status: 'needs-choice' }
}

/**
 * Whatever was thrown, as something a student can read.
 *
 * A Vault refusal (or an unreachable server) is said by its CODE, in the one
 * Spanish table: its own text is English and a remembered vault that now sits
 * outside the allowed folders must read as exactly that, not as a bare message.
 */
function reasonOf(cause: unknown): string {
  if (cause instanceof VaultError || cause instanceof TypeError) return vaultErrorMessage(cause)
  const message = cause instanceof Error ? cause.message : String(cause)
  return message.trim().length > 0 ? message : 'no sabemos por qué'
}

/** A descriptor for a path we remember but have no stored name for. */
export function descriptorFor(path: string): VaultDescriptor {
  const trimmed = path.replace(/[/\\]+$/, '')
  const name = trimmed.split(/[/\\]/).pop()
  return { path, name: name && name.length > 0 ? name : path }
}
