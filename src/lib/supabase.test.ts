import { afterEach, expect, it, vi } from 'vitest'

import { patientFetch } from './supabase'

const refused = (message: string) =>
  new Response(JSON.stringify({ code: 'PGRST303', message }), { status: 401 })

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('asks once more when the session is only early', async () => {
  vi.useFakeTimers()
  const fetched = vi
    .fn()
    .mockResolvedValueOnce(refused('JWT issued at future'))
    .mockResolvedValueOnce(new Response('[]', { status: 200 }))
  vi.stubGlobal('fetch', fetched)
  const answer = patientFetch('https://base.test/rest')
  await vi.advanceTimersByTimeAsync(1000)
  expect((await answer).status).toBe(200)
  expect(fetched).toHaveBeenCalledTimes(2)
})

it('hands over any other refusal as it is, with its body still to read', async () => {
  const fetched = vi.fn().mockResolvedValue(refused('JWT expired'))
  vi.stubGlobal('fetch', fetched)
  const answer = await patientFetch('https://base.test/rest')
  expect(await answer.json()).toMatchObject({ message: 'JWT expired' })
  expect(fetched).toHaveBeenCalledTimes(1)
})
