import type {
  LoadedNote,
  TrashedEntry,
  VaultAccess,
  VaultEntry,
  VaultStat,
  WrittenNote,
} from './vault-access'
import { vaultErrorText } from './error-messages'
import { isVaultErrorCode, VaultConflictError, VaultError, type VaultErrorCode } from './errors'

/**
 * The browser's `VaultAccess`. A thin client, and deliberately nothing more.
 *
 *     LocalBackend → VaultAccess → this → HTTP → VaultRepository → disk
 *
 * What is absent here is the design. There is no path resolution, no
 * containment check, no symlink handling — not because they were forgotten but
 * because doing them here would be theatre. A compromised page skips
 * client-side checks entirely, so the only checks that matter are the ones on
 * the privileged side, and duplicating them would create a second boundary that
 * eventually disagrees with the first about which paths are legal.
 *
 * This object cannot name an absolute path. It does not know one: the vault was
 * chosen once, server-side, and it holds only an opaque id.
 */

export interface VaultSession {
  /** Opaque id from `open`. Says nothing about the student's home directory. */
  vaultId: string
  /** Per-process capability. Without it the API refuses before parsing. */
  token: string
}

export interface VaultTransport extends VaultSession {
  baseUrl: string
  /**
   * Open the SAME folder again. A restarted server knows neither the token nor the
   * id, and refuses before doing anything, so the refused request can be repeated.
   */
  reopen?: () => Promise<VaultSession>
}

/**
 * POST to the Vault API and read a JSON answer.
 *
 * Anything that is not the Vault API answering — a network failure, or a static
 * host replying with an HTML 404/405 — is `unavailable`, reported as such. The
 * old `response.json()` surfaced it as `Unexpected token '<'`, which says
 * nothing a student can act on.
 */
async function send(
  url: string,
  token: string,
  payload: unknown,
  signal?: AbortSignal,
): Promise<Response> {
  // An ArrayBuffer and not the Blob: WebKit drops a Blob sent to the app's own protocol.
  const raw = payload instanceof ArrayBuffer
  try {
    return await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': raw ? 'application/octet-stream' : 'application/json',
        'x-campus-capability': token,
      },
      body: raw ? payload : JSON.stringify(payload),
      signal,
    })
  } catch {
    throw new VaultError('unavailable', vaultErrorText('unavailable'))
  }
}

async function read<T extends { httpOk?: boolean }>(response: Response): Promise<T> {
  try {
    const body = (await response.json()) as T | null
    if (typeof body !== 'object' || body === null) throw new Error('not an object')
    return Object.assign(body, { httpOk: response.ok })
  } catch {
    throw new VaultError('unavailable', vaultErrorText('unavailable'))
  }
}

/**
 * How long an operation may go unanswered before it counts as failed. A save that waits
 * for ever says "Guardando…" for ever; one that fails is said, kept and tried again.
 */
const PATIENCE_MS = 30_000

const post = async <T extends { httpOk?: boolean }>(
  url: string,
  token: string,
  payload: unknown,
  signal?: AbortSignal,
) => read<T>(await send(url, token, payload, signal))

interface Failure {
  ok?: boolean
  code?: string
  error?: string
  conflict?: boolean
  httpOk?: boolean
}

/** A stable code from whatever the server sent; `unknown` for an older server that sent none. */
const codeOf = (body: Failure): VaultErrorCode =>
  isVaultErrorCode(body.code) ? body.code : 'unknown'

async function ask(
  baseUrl: string,
  session: VaultSession,
  op: string,
  payload: Record<string, unknown>,
): Promise<unknown> {
  const body = await post<Answer>(
    `${baseUrl}/__campus/vault/${session.vaultId}/op`,
    session.token,
    { op, ...payload },
    AbortSignal.timeout(PATIENCE_MS),
  )
  return valueOf(body, op, String(payload.path ?? ''))
}

type Answer = Failure & { value?: unknown }

function valueOf(body: Answer, op: string, path: string): unknown {
  if (!body.httpOk || body.ok === false) {
    const detail = body.error ?? `vault ${op} failed`
    // A conflict is not an I/O failure: it means the student has two versions
    // of their own work. Flattening it into a generic Error here would lose the
    // one distinction VAULT-003 exists to preserve, and callers that catch
    // `VaultConflictError` would silently stop working over HTTP.
    if (body.conflict) {
      const code = codeOf(body)
      throw new VaultConflictError(
        path,
        detail,
        code === 'already_exists' ||
          code === 'destination_exists' ||
          code === 'conflict_missing'
          ? code
          : 'conflict_changed',
      )
    }
    // The message is the Spanish sentence for the code: anything that shows
    // `error.message` as-is (the startup banner does) stays in Spanish. The
    // server's English `detail` stays out of the message.
    throw new VaultError(codeOf(body), vaultErrorText(codeOf(body)))
  }
  return body.value
}

/** A big file over a slow disk is not a server that went away. */
const FILE_PATIENCE_MS = 180_000

async function askForFile(baseUrl: string, session: VaultSession, path: string): Promise<Blob> {
  const pieces: Blob[] = []
  for (let from = 0, whole = 1; from < whole;) {
    const response = await send(
      `${baseUrl}/__campus/vault/${session.vaultId}/bytes`,
      session.token,
      { path, from },
      AbortSignal.timeout(PATIENCE_MS),
    )
    const range = /^bytes (\S+)\/(\d+)$/.exec(response.headers.get('content-range') ?? '')
    if (!range) {
      valueOf(await read<Answer>(response), 'readFile', path)
      throw new VaultError('unavailable', vaultErrorText('unavailable'))
    }
    whole = Number(range[2])
    const piece = await response.blob()
    // It got shorter while it was being read: what came is all there is.
    if (piece.size === 0) break
    pieces.push(piece)
    from += piece.size
  }
  return new Blob(pieces)
}

/** The server that knew this session is gone: what it refused, it did not do. */
const sessionLost = (error: unknown) =>
  error instanceof VaultError &&
  (error.code === 'unauthorized' || error.code === 'unknown_vault')

export function httpVaultAccess(transport: VaultTransport): VaultAccess {
  const { baseUrl, reopen } = transport
  let session: VaultSession = { vaultId: transport.vaultId, token: transport.token }
  // Everything that was refused at once waits for the same new session.
  let reopening: Promise<VaultSession> | null = null

  const inSession = async <T>(work: (session: VaultSession) => Promise<T>): Promise<T> => {
    const used = session
    try {
      return await work(used)
    } catch (error) {
      if (!reopen || !sessionLost(error)) throw error
      if (session === used) {
        reopening ??= reopen().finally(() => {
          reopening = null
        })
        session = await reopening
      }
      return work(session)
    }
  }
  const call = (op: string, payload: Record<string, unknown>) =>
    inSession((open) => ask(baseUrl, open, op, payload))

  return {
    readNote: (relative) => call('readNote', { path: relative }) as Promise<LoadedNote>,
    writeNote: async (relative, contents, expectedMtimeMs) =>
      // A server a version behind answers null: the caller asks for the mtime itself.
      ((await call('writeNote', { path: relative, contents, expectedMtimeMs })) ??
        undefined) as WrittenNote | undefined,
    readFile: (relative) => inSession((open) => askForFile(baseUrl, open, relative)),
    addFile: async (relative, bytes) => {
      const body = await bytes.arrayBuffer()
      await inSession(async (open) =>
        valueOf(
          await post<Answer>(
            `${baseUrl}/__campus/vault/${open.vaultId}/file?path=${encodeURIComponent(relative)}`,
            open.token,
            body,
            AbortSignal.timeout(FILE_PATIENCE_MS),
          ),
          'addFile',
          relative,
        ),
      )
    },
    listDir: (relative) => call('listDir', { path: relative }) as Promise<VaultEntry[]>,
    mkdir: async (relative) => {
      await call('mkdir', { path: relative })
    },
    rename: async (from, to) => {
      await call('rename', { path: from, to })
    },
    trash: (relative) => call('trash', { path: relative }) as Promise<TrashedEntry>,
    stat: (relative) => call('stat', { path: relative }) as Promise<VaultStat | null>,
  }
}

/** Ask the API to open a folder. The one call that names an absolute path. */
export async function openVaultSession(
  baseUrl: string,
  token: string,
  path: string,
  options: { create?: boolean } = {},
): Promise<{ id: string; name: string }> {
  const payload = await post<Failure & { id?: string; name?: string }>(
    `${baseUrl}/__campus/vault/open`,
    token,
    // `create` makes the one missing folder the path names; the server still
    // decides whether it may.
    options.create ? { path, create: true } : { path },
  )
  if (!payload.httpOk || !payload.id) {
    throw new VaultError(codeOf(payload), vaultErrorText(codeOf(payload)))
  }
  return { id: payload.id, name: payload.name ?? path }
}

export async function vaultExists(
  baseUrl: string,
  token: string,
  path: string,
): Promise<boolean> {
  const payload = await post<{ exists?: boolean; httpOk?: boolean }>(
    `${baseUrl}/__campus/vault/exists`,
    token,
    { path },
  ).catch(() => null)
  return payload?.httpOk === true && payload.exists === true
}

/** The folders inside one folder, for choosing a Vault. Names only. */
export interface FolderListing {
  /** The real path that was listed. */
  path: string
  /** The folder above, or null where the server stops letting the browser climb. */
  parent: string | null
  /** Sub-folder names, already sorted. Never files. */
  dirs: string[]
}

/**
 * List the folders of `path` on the machine the Vault API runs on — which is not
 * necessarily the one the page is open on, and is why this is a request and not a
 * browser file dialog. With no `path` the server starts at its first allowed root.
 */
export async function listVaultFolders(
  baseUrl: string,
  token: string,
  path?: string,
): Promise<FolderListing> {
  const payload = await post<Failure & Partial<FolderListing>>(
    `${baseUrl}/__campus/vault/dirs`,
    token,
    path === undefined ? {} : { path },
  )
  if (!payload.httpOk || typeof payload.path !== 'string' || !Array.isArray(payload.dirs)) {
    throw new VaultError(codeOf(payload), vaultErrorText(codeOf(payload)))
  }
  return { path: payload.path, parent: payload.parent ?? null, dirs: payload.dirs }
}
