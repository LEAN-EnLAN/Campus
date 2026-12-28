import { describe, expect, it } from 'vitest'

import { trimCatalogue, type Catalogue } from './catalogue'
import bundled from './catalogue.json'
import { contextLabel, preferredModel, priceLabel } from './models'
import { PROVIDER_IDS, PROVIDERS } from './providers'

const model = (id: string, change: object = {}) => ({
  id,
  name: id.toUpperCase(),
  tool_call: true,
  release_date: '2026-01-01',
  modalities: { input: ['text'], output: ['text'] },
  limit: { context: 128000 },
  cost: { input: 1, output: 2 },
  ...change,
})
const trimmed = (...models: { id: string }[]) =>
  trimCatalogue({ groq: { models: Object.fromEntries(models.map((m) => [m.id, m])) } }, [
    'groq',
  ]).groq ?? []

describe('models.dev', () => {
  it('keeps what can answer with tools, newest first', () => {
    const kept = trimmed(
      model('a'),
      model('b', {
        release_date: '2026-05-01',
        reasoning_options: [{ type: 'effort', values: ['low'] }],
      }),
      model('no-tools', { tool_call: false }),
      model('gone', { status: 'deprecated' }),
      model('draws', { modalities: { output: ['text', 'image'] } }),
      model('x-safeguard'),
    )
    expect(kept.map((m) => [m.id, m.low])).toEqual([
      ['b', true],
      ['a', false],
    ])
  })

  it('leaves out what it does not understand, and never makes up a price', () => {
    expect(trimmed(model('a', { limit: {} }))).toEqual([])
    expect(trimmed(model('a', { cost: undefined }))[0]).toMatchObject({
      input: null,
      output: null,
    })
    for (const raw of [null, [], 'x', { groq: 3 }])
      expect(trimCatalogue(raw, ['groq'])).toEqual({})
  })

  it('the copy that ships has everyone, with the one Campus offers', () => {
    for (const id of PROVIDER_IDS) {
      const models = (bundled as Catalogue)[id]!
      expect(PROVIDERS[id].prefer, id).toContain(preferredModel(id, models)!.id)
    }
  })

  it('says it short', () => {
    expect(contextLabel(1_048_576)).toBe('1 M')
    expect(contextLabel(131_072)).toBe('131 K')
    expect([0, 0.15, 10, null].map(priceLabel)).toEqual(['Gratis', '0,15', '10', '–'])
  })
})
