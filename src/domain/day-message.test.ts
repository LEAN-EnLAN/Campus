import { describe, expect, it } from 'vitest'

import { dayMessage, type DayMessageInput, type WeekSlot } from './day-message'

// 2026-12-22 is a Tuesday.
const at = (h: number, m = 0) => new Date(2026, 11, 22, h, m)
const slots: WeekSlot[] = [
  { id: 'w', kind: 'work', day: 2, from: '09:00', to: '17:00' },
  { id: 'c', kind: 'class', day: 2, from: '19:00', to: '22:30' },
]
const base: DayMessageInput = {
  now: at(17, 10),
  slots,
  travel: 30,
  left: { amount: 33, unit: 'ejercicios' },
  cushion: 5,
  pressing: [],
}

describe('dayMessage', () => {
  it('gives permission to rest between work and class, with the numbers', () => {
    const message = dayMessage(base)
    expect(message.rest).toBe(true)
    expect(message.text).toBe(
      'Saliste de laburar. Tenés 1 h 20 antes de cursar a las 19. Te sobran 5 días. Boludeá tranqui.',
    )
  })

  it('never says to rest with something due or without cushion', () => {
    const due = dayMessage({ ...base, pressing: [{ title: 'Parcial de Redes', daysLeft: 2 }] })
    expect(due.rest).toBe(false)
    expect(due.text).toContain('Parcial de Redes es en 2 días.')
    expect(dayMessage({ ...base, cushion: 0 }).rest).toBe(false)
  })

  it('does not talk about free time it does not know', () => {
    expect(dayMessage({ ...base, slots: [] }).text).toBeNull()
  })

  it('does not call the way there free time', () => {
    expect(dayMessage({ ...base, now: at(18, 20) }).text).toBe(
      'Ya casi es hora de salir a cursar a las 19.',
    )
  })

  it('lets a late night go when the plan can take it', () => {
    const late = dayMessage({ ...base, now: at(22, 50) })
    expect(late.text).toBe(
      'Terminaste a las 22:30. Si hoy no da, no pasa nada: te sobran 5 días.',
    )
    expect(dayMessage({ ...base, now: at(22, 50), cushion: 0 }).rest).toBe(false)
  })

  it('never says there is nothing else while something is due', () => {
    const night = { ...base, now: at(22, 50), cushion: 0 }
    expect(dayMessage(night).text).toBe('Ya no tenés nada más hoy: esto y listo.')
    expect(
      dayMessage({ ...night, pressing: [{ title: 'Entrega TP 2', daysLeft: 0 }] }).text,
    ).toBe('Entrega TP 2 es hoy.')
  })

  it('past midnight is still last night, not a free morning before work', () => {
    const message = dayMessage({ ...base, now: new Date(2026, 11, 23, 1, 10) })
    expect(message.text).toContain('Terminaste a las 22:30.')
  })

  it('says until when while busy', () => {
    expect(dayMessage({ ...base, now: at(10) }).text).toBe(
      'Estás laburando hasta las 17. Lo tuyo espera: 33 ejercicios.',
    )
  })
})
