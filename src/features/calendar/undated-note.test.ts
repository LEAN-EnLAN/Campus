import { describe, expect, it } from 'vitest'

import { undatedNote } from './undated-note'

describe('undatedNote', () => {
  it('agrees in number and says where they are', () => {
    expect(undatedNote(1)).toBe('1 cosa sin fecha, en Hoy')
    expect(undatedNote(3)).toBe('3 cosas sin fecha, en Hoy')
  })
})
