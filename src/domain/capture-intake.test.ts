import { describe, expect, it } from 'vitest'

import { parseCapture } from './capture-intake'
import type { SubjectStatus } from './types'

// A Tuesday.
const TODAY = '2026-12-22'
const subject = (id: string, name: string, status: SubjectStatus = 'blocked') => ({
  id,
  name,
  status,
})
const SUBJECTS = [
  subject('am1', 'Análisis Matemático I', 'passed'),
  subject('am2', 'Análisis Matemático II', 'in_progress'),
  subject('num', 'Análisis Numérico'),
  subject('asi', 'Análisis de Sistemas de Información', 'in_progress'),
  subject('f1', 'Física I', 'regularized'),
  subject('f2', 'Física II', 'available'),
  subject('so', 'Sistemas Operativos', 'in_progress'),
]
const read = (text: string) => {
  const { subject: s, maybe, ...rest } = parseCapture(text, TODAY, SUBJECTS)
  return { ...rest, subject: s?.id ?? null, maybe: maybe.map((m) => m.id) }
}

describe('one line becomes a dated item', () => {
  it.each([
    [
      'Parcial de sistemas operativos el viernes a las 18:30',
      ['Parcial de sistemas operativos', 'midterm', '2026-12-25', '18:30', 'so'],
    ],
    ['tp 4 de am2 para el 12/1', ['Tp 4 de am2', 'assignment', '2027-01-12', null, 'am2']],
    ['Final de Física I 4/2 9hs', ['Final de Física I', 'final', '2027-02-04', '09:00', 'f1']],
    ['comprar apuntes mañana', ['Comprar apuntes', 'task', '2026-12-23', null, null]],
    [
      'inscripción a finales el 3 de febrero',
      ['Inscripción a finales', 'registration', '2027-02-03', null, null],
    ],
    [
      'clase de consulta hoy a las 6 de la tarde',
      ['Clase de consulta', 'class', TODAY, '18:00', null],
    ],
    [
      'Entrega del TP final de Física II',
      ['Entrega del TP final de Física II', 'assignment', null, null, 'f2'],
    ],
  ])('%s', (text, [title, kind, day, time, id]) => {
    expect(read(text)).toMatchObject({ title, kind, day, time, subject: id })
  })

  it('asks between two subjects being taken instead of picking one', () => {
    expect(read('parcial de análisis')).toMatchObject({ subject: null, maybe: ['am2', 'asi'] })
  })

  it('does not take the number of the TP for the number of the subject', () => {
    expect(read('TP 2 de física')).toMatchObject({ subject: 'f1' })
    expect(read('TP 1').subject).toBeNull()
  })

  it('invents nothing', () => {
    expect(read('Algo raro')).toEqual({
      title: 'Algo raro',
      kind: null,
      day: null,
      time: null,
      subject: null,
      maybe: [],
    })
    expect(read('')).toMatchObject({ title: '', kind: null, day: null })
  })
})
