import { describe, expect, it } from 'vitest'

import { nearest, slips } from './near'

const NAMES = ['Análisis Matemático I', 'Física I', 'Sistemas Operativos', 'Inglés II', 'Hoy']
const near = (typed: string) => nearest(typed, NAMES, (name) => name)

describe('nearest', () => {
  it('forgives a letter lost, added, changed or swapped, and accents', () => {
    for (const typed of ['analsis', 'anallisis', 'anslisis', 'anailsis', 'matemtico'])
      expect(near(typed), typed).toEqual(['Análisis Matemático I'])
    expect(near('sistmas operatvos')).toEqual(['Sistemas Operativos'])
    expect(near('fisca')).toEqual(['Física I'])
  })
  it('works on the beginning of a word, as it is typed', () => {
    expect(near('sitem')).toEqual(['Sistemas Operativos'])
  })
  it('does not guess from a short word, nor when only part of it fits', () => {
    expect(near('hpy')).toEqual([])
    expect(near('analsis de circuitos')).toEqual([])
    expect(near('química')).toEqual([])
    expect(near('  ')).toEqual([])
  })
  it('counts slips', () => {
    expect(slips('hola', 'hola')).toBe(0)
    expect(slips('hoal', 'hola')).toBe(1)
    expect(slips('', 'ab')).toBe(2)
  })
})
