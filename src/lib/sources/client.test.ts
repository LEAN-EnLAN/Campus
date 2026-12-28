import { afterEach, expect, it, vi } from 'vitest'

import { runAgent } from '@/lib/agent/client'
import { vaultRenewed } from '@/lib/vault/session-ids'
import { voiceStatus, makeRecording } from '@/lib/voice/client'

import { syncSources } from './client'

afterEach(() => {
  vi.unstubAllGlobals()
  delete window.__CAMPUS_VAULT_TOKEN__
})

it('after a restart of the server, everything asks for the folder by its new session', async () => {
  window.__CAMPUS_VAULT_TOKEN__ = 't'
  const asked: Record<string, unknown>[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init: RequestInit) => {
      asked.push(JSON.parse(String(init.body)) as Record<string, unknown>)
      return Promise.resolve(new Response('{"code":"unknown_vault"}', { status: 404 }))
    }),
  )
  vaultRenewed('first', 'second')

  await syncSources('first')
  await makeRecording('first', 'Ohm', [])
  await runAgent({ agent: 'claude', vault: 'first', prompt: 'hola', onEvent: () => {} }).catch(
    () => null,
  )
  await voiceStatus()

  expect(asked.map((body) => body.vault)).toEqual(['second', 'second', 'second', undefined])
})
