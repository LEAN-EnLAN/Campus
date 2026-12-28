import { afterEach, describe, expect, it, vi } from 'vitest'

import { VaultConflictError, VaultError } from './errors'
import {
  httpVaultAccess,
  listVaultFolders,
  openVaultSession,
  vaultExists,
} from './http-vault-access'

/**
 * The client reads codes, not prose, and survives a server that answers with
 * something that is not the Vault API at all (a static host's HTML 404/405).
 */

const TRANSPORT = { vaultId: 'v1', token: 't', baseUrl: 'http://localhost:5173' }

const answer = (status: number, body: unknown, contentType = 'application/json') =>
  vi.fn(
    async () =>
      new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
        headers: { 'content-type': contentType },
      }),
  )

afterEach(() => vi.unstubAllGlobals())

describe('operation errors', () => {
  it('rethrows the server code as a VaultError', async () => {
    vi.stubGlobal(
      'fetch',
      answer(400, {
        ok: false,
        code: 'name_reserved',
        error: '"CON" is a reserved device name',
      }),
    )
    const error = await httpVaultAccess(TRANSPORT)
      .readNote('CON.md')
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(VaultError)
    expect((error as VaultError).code).toBe('name_reserved')
  })

  it('rethrows a conflict as a VaultConflictError with its code, naming the path once', async () => {
    vi.stubGlobal(
      'fetch',
      answer(400, {
        ok: false,
        conflict: true,
        code: 'already_exists',
        error: 'expected a new file, but one already exists on disk',
      }),
    )
    const error = await httpVaultAccess(TRANSPORT)
      .writeNote('prueba.md', 'x', null)
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(VaultConflictError)
    expect((error as VaultConflictError).code).toBe('already_exists')
    expect((error as Error).message.split('prueba.md').length - 1).toBe(1)
  })

  it('treats an HTML answer as unavailable, not as a JSON parse error', async () => {
    vi.stubGlobal('fetch', answer(404, '<!doctype html><title>404</title>', 'text/html'))
    const error = await httpVaultAccess(TRANSPORT)
      .stat('a.md')
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(VaultError)
    expect((error as VaultError).code).toBe('unavailable')
    expect((error as Error).message).not.toMatch(/Unexpected token/)
  })

  it('treats a network failure as unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const error = await httpVaultAccess(TRANSPORT)
      .stat('a.md')
      .catch((e: unknown) => e)
    expect((error as VaultError).code).toBe('unavailable')
  })

  it('falls back to a generic code when an old server sends none', async () => {
    vi.stubGlobal('fetch', answer(400, { ok: false, error: 'something odd' }))
    const error = await httpVaultAccess(TRANSPORT)
      .stat('a.md')
      .catch((e: unknown) => e)
    expect((error as VaultError).code).toBe('unknown')
  })
})

describe('opening a folder', () => {
  it('carries the refusal code, never the English text', async () => {
    vi.stubGlobal(
      'fetch',
      answer(404, { ok: false, code: 'folder_not_found', error: 'vault not found' }),
    )
    const error = await openVaultSession('http://x', 't', '/nope').catch((e: unknown) => e)
    expect((error as VaultError).code).toBe('folder_not_found')
  })

  it('reports a host that has no Vault API as unavailable', async () => {
    vi.stubGlobal('fetch', answer(200, '<!doctype html>', 'text/html'))
    const error = await openVaultSession('http://x', 't', '/nope').catch((e: unknown) => e)
    expect((error as VaultError).code).toBe('unavailable')
  })

  it('exists is false on any failure and true only on an explicit yes', async () => {
    vi.stubGlobal('fetch', answer(200, { exists: true }))
    expect(await vaultExists('http://x', 't', '/a')).toBe(true)
    vi.stubGlobal('fetch', answer(200, '<!doctype html>', 'text/html'))
    expect(await vaultExists('http://x', 't', '/a')).toBe(false)
    vi.stubGlobal('fetch', answer(403, { ok: false, code: 'folder_outside_roots', error: 'x' }))
    expect(await vaultExists('http://x', 't', '/a')).toBe(false)
  })
})

describe('listing folders', () => {
  const listing = { path: '/home/ana', parent: null, dirs: ['Facultad', 'Zeta'] }

  it('asks the server for the folders of a path and returns the listing', async () => {
    const fetchMock = answer(200, listing)
    vi.stubGlobal('fetch', fetchMock)

    expect(await listVaultFolders('http://x', 't', '/home/ana')).toEqual(listing)

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://x/__campus/vault/dirs')
    expect(JSON.parse(String(init.body))).toEqual({ path: '/home/ana' })
    expect((init.headers as Record<string, string>)['x-campus-capability']).toBe('t')
  })

  it('without a path, lets the server start where it wants', async () => {
    const fetchMock = answer(200, listing)
    vi.stubGlobal('fetch', fetchMock)
    await listVaultFolders('http://x', 't')
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({})
  })

  it('carries the refusal code, never the English text', async () => {
    vi.stubGlobal(
      'fetch',
      answer(403, { ok: false, code: 'folder_outside_roots', error: 'outside' }),
    )
    const error = await listVaultFolders('http://x', 't', '/etc').catch((e: unknown) => e)
    expect((error as VaultError).code).toBe('folder_outside_roots')
  })

  it('reports a host that has no Vault API as unavailable', async () => {
    vi.stubGlobal('fetch', answer(200, '<!doctype html>', 'text/html'))
    const error = await listVaultFolders('http://x', 't').catch((e: unknown) => e)
    expect((error as VaultError).code).toBe('unavailable')
  })
})

describe('opening a folder that may not exist yet', () => {
  it('sends create only when asked to', async () => {
    const fetchMock = answer(200, { id: 'i', name: 'Campus' })
    vi.stubGlobal('fetch', fetchMock)

    await openVaultSession('http://x', 't', '/home/ana/Campus', { create: true })
    await openVaultSession('http://x', 't', '/home/ana/Campus')

    const bodies = (fetchMock.mock.calls as unknown as [string, RequestInit][]).map(
      ([, init]) => JSON.parse(String(init.body)) as unknown,
    )
    expect(bodies).toEqual([
      { path: '/home/ana/Campus', create: true },
      { path: '/home/ana/Campus' },
    ])
  })
})

describe('a server that restarted', () => {
  /** Knows one session; anything else is refused before being looked at. */
  const server = (valid: () => string) =>
    vi.fn(async (url: string, init: RequestInit) => {
      const token = (init.headers as Record<string, string>)['x-campus-capability']
      const id = /vault\/(.+)\/op/.exec(url)![1]
      const code =
        token !== valid() ? 'unauthorized' : id !== valid() ? 'unknown_vault' : undefined
      return Response.json(code ? { ok: false, code } : { ok: true, value: { mtimeMs: 7 } }, {
        status: code ? 401 : 200,
      })
    })

  it('is opened again once for everything that was refused, and each is repeated', async () => {
    const fetch = server(() => 'new')
    vi.stubGlobal('fetch', fetch)
    const reopen = vi.fn(async () => ({ vaultId: 'new', token: 'new' }))
    const access = httpVaultAccess({ vaultId: 'old', token: 'old', baseUrl: '', reopen })
    const answers = await Promise.all([
      access.writeNote('a.md', 'x', 1),
      access.stat('b.md'),
      access.stat('c.md'),
    ])
    expect(answers.map((a) => a?.mtimeMs)).toEqual([7, 7, 7])
    expect(reopen).toHaveBeenCalledOnce()
    await access.stat('d.md')
    expect(fetch).toHaveBeenCalledTimes(7)
  })

  it('that refuses the new session too is an error, not a loop', async () => {
    vi.stubGlobal(
      'fetch',
      server(() => 'nobody'),
    )
    const reopen = vi.fn(async () => ({ vaultId: 'new', token: 'new' }))
    const access = httpVaultAccess({ vaultId: 'old', token: 'old', baseUrl: '', reopen })
    await expect(access.stat('a.md')).rejects.toMatchObject({ code: 'unauthorized' })
    expect(reopen).toHaveBeenCalledOnce()
  })

  it('that never answers is a failure after a while', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort())
    vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
      init.signal?.throwIfAborted()
      return new Promise(() => {})
    })
    await expect(httpVaultAccess(TRANSPORT).writeNote('a.md', 'x', 1)).rejects.toMatchObject({
      code: 'unavailable',
    })
    timeout.mockRestore()
  })
})
