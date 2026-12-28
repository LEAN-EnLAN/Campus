import { Blob as NodeBlob } from 'node:buffer'

import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { readRecording } from './client'

const PIECE = 4
const asked: number[] = []

/** Serves `file` four bytes at a time; `change` spoils one of the answers. */
function bridge(
  file: string,
  change: (from: number) => Partial<ResponseInit> | null = () => null,
) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => {
      init.signal?.throwIfAborted()
      const { from } = JSON.parse(init.body as string) as { from: number }
      asked.push(from)
      const piece = file.slice(from, from + PIECE)
      const range = piece ? `${from}-${from + piece.length - 1}` : '*'
      return new Response(piece, {
        status: piece ? 206 : 416,
        headers: {
          'content-type': 'video/mp4',
          'content-range': `bytes ${range}/${file.length}`,
        },
        ...change(from),
      })
    }),
  )
}

beforeEach(() => {
  asked.length = 0
  // The test DOM has a Blob of its own, which does not know the ones `fetch` answers with.
  vi.stubGlobal('Blob', NodeBlob)
  window.__CAMPUS_VAULT_TOKEN__ = 'tok'
})
afterEach(() => {
  delete window.__CAMPUS_VAULT_TOKEN__
  vi.unstubAllGlobals()
})

it('puts a recording together from its pieces', async () => {
  bridge('0123456789')
  const film = await readRecording('v', 'Videos/a.mp4')
  expect(await film!.text()).toBe('0123456789')
  expect(film!.type).toBe('video/mp4')
  expect(asked).toEqual([0, 4, 8])
})

it('one that ends exactly with a piece is not asked for more', async () => {
  bridge('01234567')
  expect((await readRecording('v', 'a.mp4'))?.size).toBe(8)
  expect(asked).toEqual([0, 4])
})

it('is nothing when a piece is missing, when it changed half way, or when it is empty', async () => {
  bridge('0123456789', (from) => (from === 4 ? { status: 404 } : null))
  expect(await readRecording('v', 'a.mp4')).toBeNull()
  bridge('0123456789', (from) =>
    from === 4 ? { headers: { 'content-range': 'bytes 4-7/99' } } : null,
  )
  expect(await readRecording('v', 'a.mp4')).toBeNull()
  bridge('')
  expect(await readRecording('v', 'a.mp4')).toBeNull()
})

it('stops asking once nobody wants it', async () => {
  const left = new AbortController()
  bridge('0123456789', (from) => {
    if (from === 4) left.abort()
    return null
  })
  expect(await readRecording('v', 'a.mp4', left.signal)).toBeNull()
  expect(asked).toEqual([0, 4])
})
