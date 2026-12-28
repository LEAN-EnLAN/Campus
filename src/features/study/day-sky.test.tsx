import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'

import { hoursLabel, USUAL_HOURS, type StudyHours } from '@/domain/study-hours'

import { DaySky } from './day-sky'

let saved: { hours: StudyHours; part: string } | null = null
function Sky() {
  const [hours, setHours] = useState<StudyHours>(USUAL_HOURS.night)
  return (
    <DaySky
      hours={hours}
      onChange={(next, part) => {
        saved = { hours: next, part }
        setHours(next)
      }}
    />
  )
}

describe('the hours of study', () => {
  it('has the sun and the moon on it at once, and either takes the hours there', async () => {
    const user = userEvent.setup()
    render(<Sky />)
    expect(screen.getByRole('button', { name: 'De noche' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(screen.getByRole('button', { name: 'De día' }))
    expect(saved).toEqual({ hours: USUAL_HOURS.day, part: 'day' })
    expect(screen.getByText(hoursLabel(USUAL_HOURS.day))).toBeInTheDocument()
  })

  it('goes from the moon to the sun with the keyboard', async () => {
    const user = userEvent.setup()
    render(<Sky />)
    const pane = screen.getByRole('slider', { name: 'Tus horas' })
    expect(pane).toHaveAttribute('aria-valuetext', hoursLabel(USUAL_HOURS.night))
    pane.focus()
    for (let i = 0; i < 12; i++) await user.keyboard('{PageDown}')
    expect(saved?.part).toBe('day')
    expect(pane).toHaveAttribute('aria-valuetext', hoursLabel(saved!.hours))
  })

  it('gives a click on the glass to the sun or the moon under it', () => {
    render(<Sky />)
    const pane = screen.getByRole('slider', { name: 'Tus horas' })
    pane.setPointerCapture = () => {}
    document.elementsFromPoint = () => [pane, screen.getByRole('button', { name: 'De día' })]
    fireEvent.pointerDown(pane, { button: 0 })
    fireEvent.pointerUp(pane)
    expect(saved).toEqual({ hours: USUAL_HOURS.day, part: 'day' })
  })

  it('a click that trembles is still a click', () => {
    render(<Sky />)
    saved = null
    const pane = screen.getByRole('slider', { name: 'Tus horas' })
    pane.setPointerCapture = () => {}
    document.elementsFromPoint = () => [pane, screen.getByRole('button', { name: 'De día' })]
    fireEvent.pointerDown(pane, { button: 0, clientX: 100 })
    fireEvent.pointerMove(pane, { clientX: 102 })
    fireEvent.pointerUp(pane, { clientX: 102 })
    expect(saved).toEqual({ hours: USUAL_HOURS.day, part: 'day' })
    // And the arrows go on from what was pressed.
    expect(pane).toHaveFocus()
  })

  it('goes to either end of the day with Inicio and Fin, and says nothing twice', async () => {
    const user = userEvent.setup()
    render(<Sky />)
    const pane = screen.getByRole('slider', { name: 'Tus horas' })
    pane.focus()
    await user.keyboard('{Home}')
    expect(saved!.hours.from).toBe('06:00')
    await user.keyboard('{End}')
    expect(saved!.hours.to).toBe('06:00')
    saved = null
    await user.keyboard('{End}')
    expect(saved).toBeNull()
  })

  it('pulls one end and leaves the other where it was', async () => {
    const user = userEvent.setup()
    render(<Sky />)
    screen.getByRole('slider', { name: 'Desde' }).focus()
    await user.keyboard('{ArrowLeft}')
    expect(saved!.hours.to).toBe(USUAL_HOURS.night.to)
    expect(saved!.hours.from).not.toBe(USUAL_HOURS.night.from)
  })
})
