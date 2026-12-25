import { expect, it } from 'vitest'

import { splitPlan } from './agent-chat'

it('takes the plan line out of the answer', () => {
  expect(
    splitPlan('Te conviene Análisis.\n\nPLAN: 60 ejercicios de Análisis para el 13/1'),
  ).toEqual({
    text: 'Te conviene Análisis.',
    plan: '60 ejercicios de Análisis para el 13/1',
  })
})

it('reads it in bold too, and leaves an answer without one alone', () => {
  expect(splitPlan('Dale.\n**PLAN:** 20 temas de Física para el 3/2').plan).toBe(
    '20 temas de Física para el 3/2',
  )
  expect(splitPlan('Tu plan es bueno.')).toEqual({ text: 'Tu plan es bueno.', plan: null })
})
