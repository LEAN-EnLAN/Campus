import { afterEach, describe, expect, it, vi } from 'vitest'

import { VaultError } from '@/lib/vault/errors'

import { resolveRuntimeCapabilities } from './runtime-capabilities'
import { vaultToken, withVaultToken } from './vault-token'

/** The server restarted under an open page: a new token, and no folder open. */

const page = (token: string) =>
  `<!doctype html><script>window.__CAMPUS_VAULT_TOKEN__ = ${JSON.stringify(token)}</script>`

afterEach(() => {
  vi.unstubAllGlobals()
  delete window.__CAMPUS_VAULT_TOKEN__
})

describe('the token of the server that is running now', () => {
  it('is read from the page once, for everything that was refused', async () => {
    window.__CAMPUS_VAULT_TOKEN__ = 'old'
    const fetch = vi.fn(async () => new Response(page('new "1"')))
    vi.stubGlobal('fetch', fetch)
    const ask = async (token: string) => {
      if (token === 'old') throw new VaultError('unauthorized')
      return token
    }
    expect(await Promise.all([withVaultToken(ask), withVaultToken(ask)])).toEqual([
      'new "1"',
      'new "1"',
    ])
    expect(fetch).toHaveBeenCalledOnce()
    expect(vaultToken()).toBe('new "1"')
  })

  it('leaves any other refusal alone', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    await expect(
      withVaultToken(async () => Promise.reject(new VaultError('folder_not_found'))),
    ).rejects.toMatchObject({ code: 'folder_not_found' })
    expect(fetch).not.toHaveBeenCalled()
  })
})

it('an open folder is opened again by itself and the save goes through', async () => {
  let running = 'one'
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const { pathname } = new URL(url, window.location.origin)
    if (pathname === '/') return new Response(page(running))
    if (pathname.startsWith('/academic-catalog')) return new Response('[]')
    const token = (init!.headers as Record<string, string>)['x-campus-capability']
    calls.push(pathname + ' ' + String(init!.body).slice(0, 60))
    if (token !== running)
      return Response.json({ ok: false, code: 'unauthorized' }, { status: 401 })
    if (pathname.endsWith('/open'))
      return Response.json({ id: `id-${running}`, name: 'Campus' })
    return Response.json(
      pathname.includes(`id-${running}/`)
        ? { ok: true, value: { mtimeMs: 5 } }
        : { ok: false, code: 'unknown_vault' },
    )
  })
  window.__CAMPUS_VAULT_TOKEN__ = 'one'
  const access = await resolveRuntimeCapabilities({}).openCopyFolder!('/home/x/Campus')
  running = 'two'
  expect(await access.writeNote('a.md', 'x', 1)).toEqual({ mtimeMs: 5 })
  // The folder is opened as it is: one that went away is not made again, empty.
  expect(calls.filter((c) => c.includes('/open')).at(-1)).not.toContain('create')
})
