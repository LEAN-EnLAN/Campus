import { describe, expect, it } from 'vitest'

import { parseTaking } from './taking-intake'
import type { SubjectStatus } from './types'

const s = (name: string, status: SubjectStatus = 'available') => ({ id: name, name, status })
const PLAN = [
  s('Análisis Matemático I', 'passed'),
  s('Análisis Matemático II'),
  s('Análisis Numérico'),
  s('Física I', 'passed'),
  s('Física II'),
  s('Inglés I'),
  s('Inglés II'),
  s('Sintaxis y Semántica de los Lenguajes'),
  s('Álgebra y Geometría Analítica', 'passed'),
]
const read = (text: string) => {
  const taking = parseTaking(text, PLAN)
  return (
    taking && {
      found: taking.found.map((x) => x.name),
      ask: taking.ask.map((a) => [a.said, ...a.options.map((x) => x.name)]),
      unknown: taking.unknown,
    }
  )
}

describe('"curso …"', () => {
  it.each([
    'Curso Análisis 2, Física 2 y Sintaxis',
    'este cuatri curso am2, fisica II y sintaxis y semántica',
    'Estoy cursando analisis matematico 2, física 2, sintaxis este cuatrimestre.',
  ])('%s', (text) => {
    expect(read(text)).toEqual({
      found: ['Análisis Matemático II', 'Física II', 'Sintaxis y Semántica de los Lenguajes'],
      ask: [],
      unknown: [],
    })
  })

  it('asks which one when the name fits several, and leaves out what is passed', () => {
    expect(read('curso inglés')?.ask).toEqual([['inglés', 'Inglés I', 'Inglés II']])
    expect(read('curso física')?.found).toEqual(['Física II'])
    expect(read('curso análisis')?.ask).toEqual([
      ['análisis', 'Análisis Matemático II', 'Análisis Numérico'],
    ])
  })

  it('never makes one up', () => {
    expect(read('Curso Física 2 y Cocina')).toMatchObject({
      found: ['Física II'],
      unknown: ['Cocina'],
    })
    expect(read('Curso cocina')).toBeNull()
    expect(read('Curso Física 3')).toBeNull()
  })

  it.each([
    '¿Curso Física 2 o Inglés?',
    'Curso de verano recomendado para principiantes',
    'Curso los martes y jueves de 19 a 22',
    'Curso Física 2 y no entiendo nada de lo que explican',
    'Análisis 2 y Física 2',
  ])('leaves alone: %s', (text) => {
    expect(read(text)).toBeNull()
  })
})
