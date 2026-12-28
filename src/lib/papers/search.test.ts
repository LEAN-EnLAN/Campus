import { afterEach, expect, it, vi } from 'vitest'

import { searchPapers } from './search'

afterEach(() => vi.unstubAllGlobals())
const signal = new AbortController().signal

const ANSWERS: Record<string, unknown> = {
  'api.crossref.org': {
    message: {
      items: [
        {
          DOI: '10.1/uno',
          title: ['Repaso <i>espaciado</i>'],
          abstract: '<jats:title>Resumen</jats:title><jats:p>Funciona &amp; dura.</jats:p>',
          author: [{ family: 'Pérez' }, { family: 'López' }],
          issued: { 'date-parts': [[2021]] },
          'container-title': ['Revista'],
          'updated-by': [{ type: 'retraction' }],
        },
        { DOI: '10.1/sin-resumen', title: ['Vacío'] },
      ],
    },
  },
  'es.wikipedia.org': {
    query: {
      pages: [
        {
          title: 'Repaso',
          fullurl: 'https://es.wikipedia.org/wiki/Repaso',
          extract: 'Es volver.',
        },
      ],
    },
  },
}

it('reads what each index has, and one that is down stops nobody', async () => {
  const asked: string[] = []
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    asked.push(url)
    expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' })
    const answer = ANSWERS[new URL(url).hostname]
    return answer
      ? Promise.resolve(new Response(JSON.stringify(answer)))
      : Promise.reject(new TypeError('offline'))
  })
  const { found, offline } = await searchPapers('repaso & más', signal)
  expect(offline).toBe(false)
  expect(found).toEqual([
    {
      title: 'Repaso espaciado',
      url: 'https://doi.org/10.1/uno',
      text: 'Funciona & dura.',
      about: 'Pérez, López · 2021 · Revista',
      retracted: true,
    },
    {
      title: 'Repaso',
      url: 'https://es.wikipedia.org/wiki/Repaso',
      text: 'Es volver.',
      about: 'Wikipedia',
      retracted: false,
    },
  ])
  expect(asked.join()).not.toMatch(/mailto|email/)
})

it('says when nobody answered', async () => {
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')))
  expect(await searchPapers('x', signal)).toEqual({ found: [], offline: true })
})

it('one that was called off does not keep the next one waiting', async () => {
  const asked: string[] = []
  vi.stubGlobal('fetch', (url: string, { signal: stop }: RequestInit) => {
    if (url.includes('crossref'))
      asked.push(new URL(url).searchParams.get('query.bibliographic')!)
    return stop?.aborted
      ? Promise.reject(stop.reason as Error)
      : Promise.resolve(new Response('{}'))
  })
  const off = new AbortController()
  const first = ['uno', 'dos', 'tres'].map((query) => searchPapers(query, off.signal))
  off.abort()
  const began = performance.now()
  await searchPapers('nueva', signal)
  expect(performance.now() - began).toBeLessThan(500)
  expect(asked).toEqual(['nueva'])
  await Promise.all(first)
})
