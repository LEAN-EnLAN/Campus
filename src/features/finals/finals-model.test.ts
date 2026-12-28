import { expect, it } from 'vitest'

import { windowSentence } from './finals-model'

it('claims the correlativas are met only when we know it', () => {
  const closed = { kind: 'closed', untilYear: 2026 } as Parameters<typeof windowSentence>[0]
  expect(windowSentence(closed, true)).toBe('Pide correlativas, y ya las tenés')
  expect(windowSentence(closed, false)).toBe('Pide correlativas desde abril de 2026')
  expect(windowSentence({ kind: 'unknown' }, true)).toBeNull()
})
