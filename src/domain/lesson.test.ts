import { describe, expect, it } from 'vitest'

import { isByModel } from './citations'
import {
  bySubject,
  byDue,
  isDue,
  lessonNote,
  pathOf,
  readStep,
  recordLesson,
  scoreOf,
  type LessonRecord,
} from './lesson'

describe('a step, as whoever teaches writes it', () => {
  it('has a verdict, something to say, one question and its options', () => {
    expect(
      readStep(
        [
          'RESULTADO: casi',
          'El numerador está bien.',
          '',
          'PREGUNTA: ¿Cuánto da $2-2$?',
          'A) 0',
          'B) 4',
        ].join('\n'),
      ),
    ).toEqual({
      verdict: 'casi',
      text: 'El numerador está bien.',
      question: '¿Cuánto da $2-2$?',
      options: ['0', '4'],
      end: null,
      plan: [],
      idea: null,
    })
  })

  it('says the plan and which idea it asks about, once they are whole', () => {
    const raw = 'PLAN: Carga; **Corriente**; Ley de Ohm.\nIDEA: Corriente\nPREGUNTA: ¿Qué es?'
    expect(readStep(raw)).toMatchObject({
      plan: ['Carga', 'Corriente', 'Ley de Ohm'],
      idea: 'Corriente',
      question: '¿Qué es?',
      text: '',
    })
    expect(readStep('PLAN: Carga; Corr', true)).toMatchObject({ plan: [], text: '' })
    expect(readStep('PLAN:\n1. Carga\n2. Corriente\n\nHola.')).toMatchObject({
      plan: ['Carga', 'Corriente'],
      text: 'Hola.',
    })
    // In a sentence it is a word like any other.
    expect(readStep('Idea: pensalo como agua.').text).toBe('Idea: pensalo como agua.')
  })

  it('is read the same with the bold and the accents models add', () => {
    const step = readStep(
      '**RESULTADO: Bien**\nEso.\n\n**PREGUNTA:** ¿Y ahora?\n- **A)** Sí\n- **B)** No',
    )
    expect(step).toMatchObject({
      verdict: 'bien',
      question: '¿Y ahora?',
      options: ['Sí', 'No'],
    })
    expect(readStep('FIN\nSABÉS: factorizar; simplificar.\nREPASÁ: nada').end).toEqual({
      knows: ['factorizar', 'simplificar'],
      review: [],
    })
  })

  it('never shows half of a mark while it arrives', () => {
    expect(readStep('Mirá esto.\nPREGU', true).text).toBe('Mirá esto.')
    expect(readStep('RESUL', true).text).toBe('')
    expect(readStep('Mirá esto.\nPREGU').text).toBe('Mirá esto.\nPREGU')
  })

  it('a list before the question is part of the text', () => {
    const step = readStep('A) no es una opción acá\nPREGUNTA: ¿Cuál?\nA) uno\nB) dos')
    expect(step.text).toBe('A) no es una opción acá')
    expect(step.options).toEqual(['uno', 'dos'])
  })
})

describe('the way through a topic', () => {
  const steps = (...raw: string[]) => raw.map((one) => readStep(one))

  it('each answer counts for the idea it was asked about', () => {
    const { ideas, of } = pathOf(
      steps(
        'PLAN: Carga; Corriente; Ley de Ohm\nIDEA: Corriente\nPREGUNTA: ¿a?',
        'RESULTADO: mal\nIDEA: 1\nPREGUNTA: ¿b?',
        // A hint: nothing graded, the same idea.
        'Pensá en agua.\nPREGUNTA: ¿b?',
        'RESULTADO: bien\nPREGUNTA: el ejercicio de todo',
        'RESULTADO: mal\nFIN\nSABÉS: carga\nREPASÁ: la corriente',
      ),
    )
    expect(ideas.map((idea) => idea.verdict)).toEqual(['bien', 'mal', null])
    expect(of).toEqual([1, 0, 0, 0, 0])
  })

  it('a base added on the way keeps what was seen', () => {
    const { ideas } = pathOf(
      steps(
        'PLAN: Corriente; Ley de Ohm\nIDEA: Corriente\nPREGUNTA: ¿a?',
        'RESULTADO: casi\nPLAN: Carga; Corriente; Ley de Ohm\nIDEA: Carga\nPREGUNTA: ¿b?',
      ),
    )
    expect(ideas).toEqual([
      { name: 'Carga', verdict: null },
      { name: 'Corriente', verdict: 'casi' },
      { name: 'Ley de Ohm', verdict: null },
    ])
  })

  it('without a plan there is none', () => {
    expect(pathOf(steps('PREGUNTA: ¿a?')).ideas).toEqual([])
  })
})

describe('coming back to a topic', () => {
  const lesson = (over: Partial<LessonRecord>) => ({
    id: 'x',
    topic: 'Límites',
    subjectId: null,
    day: '2026-08-10',
    right: 4,
    answers: 5,
    knows: [],
    review: [],
    ...over,
  })

  it('goes further away each time it goes well, and starts over when it does not', () => {
    let records = recordLesson([], lesson({}))
    expect(records[0]).toMatchObject({ rung: 1, nextOn: '2026-08-13' })
    records = recordLesson(records, lesson({ id: 'y', topic: 'limites ', day: '2026-08-13' }))
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({ id: 'x', rung: 2, nextOn: '2026-08-20' })
    records = recordLesson(records, lesson({ right: 1, day: '2026-08-20' }))
    expect(records[0]).toMatchObject({ rung: 0, nextOn: '2026-08-21' })
  })

  it('remembers the ideas it did not touch this time', () => {
    const idea = (name: string, verdict: 'bien' | 'mal' | null) => ({ name, verdict })
    let records = recordLesson(
      [],
      lesson({ ideas: [idea('Carga', 'bien'), idea('Ohm', 'mal')] }),
    )
    records = recordLesson(
      records,
      lesson({ ideas: [idea('carga', null), idea('Ohm', 'bien')] }),
    )
    expect(records[0]?.ideas).toEqual([idea('carga', 'bien'), idea('Ohm', 'bien')])
    // Whoever taught this time made no plan.
    expect(recordLesson(records, lesson({ ideas: [] }))[0]?.ideas).toHaveLength(2)
  })

  it('goes by subject, the loose topics last', () => {
    const records = [
      lesson({ topic: 'Kant' }),
      lesson({ topic: 'Límites', subjectId: 'am1' }),
    ].map((one) => recordLesson([], one)[0]!)
    expect(bySubject(records).map((group) => group.subjectId)).toEqual(['am1', null])
  })

  it('puts first what is due first', () => {
    const records = [
      ...recordLesson([], lesson({ topic: 'B', day: '2026-08-12' })),
      ...recordLesson([], lesson({ topic: 'A' })),
    ]
    expect(byDue(records).map((r) => r.topic)).toEqual(['A', 'B'])
    expect(isDue(records[1]!, '2026-08-13')).toBe(true)
    expect(isDue(records[0]!, '2026-08-13')).toBe(false)
  })

  it('counts "casi" as half, and the steps that graded nothing as nothing', () => {
    expect(scoreOf([null, 'bien', 'casi', 'mal'])).toEqual({ right: 1.5, answers: 3 })
  })
})

it('a lesson becomes a note', () => {
  const note = lessonNote('Límites', [
    { step: readStep('Mirá.\nPREGUNTA: ¿Cuánto?\nA) 1\nB) 2'), answer: 'B) 2' },
    { step: readStep('FIN\nSABÉS: factorizar\nREPASÁ: signos'), answer: null },
  ])
  expect(note).toContain('# Límites')
  expect(note).toContain('- factorizar')
  expect(note).toContain('**¿Cuánto?**')
  expect(note).toContain('> B) 2')
  expect(isByModel(note)).toBe(true)
})
