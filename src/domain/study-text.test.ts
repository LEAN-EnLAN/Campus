import { describe, expect, it } from 'vitest'

import { unitFor } from './study-text'

describe('unitFor', () => {
  it('says one of them in singular', () => {
    for (const [many, one] of [
      ['ejercicios', 'ejercicio'],
      ['guías', 'guía'],
      ['páginas', 'página'],
      ['clases', 'clase'],
      ['apuntes', 'apunte'],
      ['unidades', 'unidad'],
      ['parciales', 'parcial'],
      ['lecciones', 'lección'],
      ['resúmenes', 'resumen'],
      ['exámenes', 'examen'],
      ['pdf', 'pdf'],
    ] as const) {
      expect(unitFor(1, many)).toBe(one)
      expect(unitFor(2, many)).toBe(many)
    }
  })
})
