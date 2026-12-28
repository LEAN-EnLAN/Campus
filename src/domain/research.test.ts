import { expect, it } from 'vitest'

import { isAbout, isAllWell, readPlan, readSources, webAddress, worthKeeping } from './research'

it('reads a plan, and makes one when there is none', () => {
  expect(
    readPlan(
      'PREGUNTAS: ¿Qué es?; ¿Funciona en adultos?\n**BUSCAR:** "spaced repetition"; repaso espaciado',
      'x',
    ),
  ).toEqual({
    questions: ['¿Qué es?', '¿Funciona en adultos?'],
    searches: ['spaced repetition', 'repaso espaciado'],
  })
  expect(readPlan('No sé.', '¿Qué es?')).toEqual({
    questions: ['¿Qué es?'],
    searches: ['¿Qué es?'],
  })
})

it('only takes sources that were really opened', () => {
  const text = [
    'FUENTE: Ley 24.521 | https://www.argentina.gob.ar/norma/25394/?x=1 | Regula la educación superior.',
    'FUENTE: Inventada | https://nada.org/paper | Dice lo que hace falta.',
    'FUENTE: Sin dirección | la vi en clase | Algo.',
    '- FUENTE: Con script | javascript:alert(1) | Algo.',
  ].join('\n')
  const opened = ['ley de educación superior', 'https://argentina.gob.ar/norma/25394']
  expect(readSources(text, opened)).toEqual([
    {
      title: 'Ley 24.521',
      url: 'https://www.argentina.gob.ar/norma/25394/?x=1',
      text: 'Regula la educación superior.',
      about: 'argentina.gob.ar',
    },
  ])
})

it('keeps one of each and nothing that was retracted', () => {
  const one = { title: 'Uno', url: 'https://doi.org/10.1/A', text: 'a', about: null }
  expect(
    worthKeeping([
      one,
      { ...one, title: 'Otro nombre', url: 'http://dx.doi.org/10.1/a' },
      { ...one, title: 'UNO', url: 'https://b.org' },
      { ...one, title: 'Retirado', url: 'https://c.org', retracted: true },
    ]),
  ).toEqual([one])
})

it('knows an address and a "fine"', () => {
  expect(webAddress('file:///etc/passwd')).toBeNull()
  expect(isAllWell('**BIEN.**')).toBe(true)
  expect(isAllWell('Bien, pero falta')).toBe(false)
})

it('leaves out what is about something else', () => {
  const paper = (title: string) => ({ title, text: 'Con estudiantes universitarios.' })
  const query = 'práctica distribuida estudiantes universitarios'
  expect(isAbout(query, paper('Distribuir las prácticas'))).toBe(true)
  expect(isAbout(query, paper('Comunicación oral'))).toBe(false)
  expect(isAbout('TIC', paper('Lo que sea'))).toBe(true)
})
