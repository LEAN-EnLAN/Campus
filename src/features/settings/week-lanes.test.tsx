import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'

import type { WeekSlot } from '@/domain/day-message'
import { stretchOf, USUAL_HOURS } from '@/domain/study-hours'

import { SayWeek, WeekLanes } from './week-lanes'

function Week({ initial = [] }: { initial?: WeekSlot[] }) {
  const [week, setWeek] = useState<WeekSlot[]>(initial)
  return (
    <>
      <WeekLanes
        week={week}
        stretch={stretchOf(USUAL_HOURS.night)}
        travel={30}
        onChange={setWeek}
      />
      <SayWeek week={week} onChange={setWeek} />
    </>
  )
}

describe('the week under the hours', () => {
  it('is said in a sentence, opened with the keyboard, changed and removed', async () => {
    const user = userEvent.setup()
    render(<Week />)
    await user.type(
      screen.getByRole('textbox', { name: /compromiso/ }),
      'laburo de lunes a viernes de 9 a 17{Enter}',
    )
    // Five days, one stop.
    const bar = screen.getByRole('button', { name: 'Trabajo, lunes a viernes, 9 a 17' })

    bar.focus()
    await user.keyboard('{Enter}')
    await user.click(screen.getByRole('button', { name: 'Viernes' }))
    await user.click(screen.getByRole('button', { name: 'Cursada' }))
    const until = screen.getByRole('textbox', { name: 'Hasta' })
    await user.clear(until)
    await user.type(until, '18{Enter}')
    await user.click(screen.getByRole('button', { name: 'Listo' }))
    const changed = screen.getByRole('button', { name: 'Cursada, lunes a jueves, 9 a 18' })

    changed.focus()
    await user.keyboard('{Enter}')
    await user.click(screen.getByRole('button', { name: 'Sacar de mi semana' }))
    expect(screen.queryByRole('button', { name: /^Cursada,/ })).toBeNull()
  })

  it('a watch before six belongs to the night before', async () => {
    const user = userEvent.setup()
    render(<Week />)
    await user.type(
      screen.getByRole('textbox', { name: /compromiso/ }),
      'guardia martes de 0 a 8{Enter}',
    )
    const drawn = [...document.querySelectorAll<HTMLElement>('.lane-block')]
    expect(drawn.map((block) => block.dataset.row).sort()).toEqual(['0', '1'])
  })

  it('a Monday before six is drawn on the Sunday it belongs to', () => {
    render(<Week initial={[{ id: 'a', kind: 'work', day: 1, from: '00:00', to: '05:00' }]} />)
    expect(screen.getByRole('button', { name: 'Trabajo, lunes, 0 a 5' }).dataset.row).toBe('5')
    expect(document.querySelectorAll('.lane')).toHaveLength(6)
  })

  /** The lanes as a page lays them out: a pixel a minute, from 6 to 6. */
  function laid() {
    const lanes = document.querySelector<HTMLElement>('.lanes')!
    lanes.setPointerCapture = () => {}
    lanes.getBoundingClientRect = () => new DOMRect(0, 0, 1440, 180)
    return (hour: number, row: number) => ({
      button: 0,
      clientX: (hour - 6) * 60,
      clientY: row * 36 + 18,
    })
  }

  it('paints past midnight on the small hours of the day after', () => {
    render(<Week />)
    const spot = laid()
    const lanes = document.querySelector('.lanes')!
    fireEvent.pointerDown(lanes, spot(25.1, 1))
    fireEvent.pointerMove(lanes, spot(27.9, 1))
    fireEvent.pointerUp(lanes, spot(27.9, 1))
    const block = screen.getByRole('button', { name: 'Cursada, miércoles, 1 a 4' })
    expect(block.dataset.row).toBe('1')
  })

  it('moves back from midnight in half hours, and up or down is only a click', () => {
    render(<Week initial={[{ id: 'a', kind: 'class', day: 1, from: '20:00', to: '23:59' }]} />)
    const spot = laid()
    const lanes = document.querySelector('.lanes')!
    const block = screen.getByRole('button', { name: 'Cursada, lunes, 20 a 24' })
    block.getBoundingClientRect = () => new DOMRect(840, 2, 240, 32)
    fireEvent.pointerDown(block, spot(22, 0))
    fireEvent.pointerMove(lanes, spot(21, 0))
    fireEvent.pointerUp(lanes, spot(21, 0))
    const moved = screen.getByRole('button', { name: 'Cursada, lunes, 19 a 23' })
    moved.getBoundingClientRect = () => new DOMRect(780, 2, 240, 32)
    fireEvent.pointerDown(moved, spot(21, 0))
    fireEvent.pointerMove(lanes, spot(21, 1))
    fireEvent.pointerUp(lanes, spot(21, 1))
    expect(screen.getByRole('dialog', { name: 'Cursada, lunes' })).toBeInTheDocument()
  })

  it('takes 24 as an end, stays open through a change and gives the focus back', async () => {
    const user = userEvent.setup()
    render(<Week initial={[{ id: 'a', kind: 'class', day: 1, from: '20:00', to: '22:00' }]} />)
    screen.getByRole('button', { name: /^Cursada,/ }).focus()
    await user.keyboard('{Enter}')
    const until = screen.getByRole('textbox', { name: 'Hasta' })
    await user.clear(until)
    await user.type(until, '24{Enter}')
    expect(until).toHaveValue('24:00')
    await user.click(screen.getByRole('button', { name: 'Listo' }))
    expect(screen.getByRole('button', { name: 'Cursada, lunes, 20 a 24' })).toHaveFocus()
  })

  it('draws days in a row as one block and says what each day has left', async () => {
    const user = userEvent.setup()
    render(<Week />)
    const say = screen.getByRole('textbox', { name: /compromiso/ })
    await user.type(say, 'laburo de lunes a viernes de 9 a 17{Enter}')
    expect(document.querySelectorAll('.lane-block')).toHaveLength(1)
    await user.type(say, 'curso martes y jueves de 19 a 22:30{Enter}')
    expect(document.querySelectorAll('.lane-block')).toHaveLength(3)
    // 21 a 0:30, less the class.
    expect(
      [...document.querySelectorAll('.lane-left')].map((left) => left.textContent),
    ).toEqual([
      'Lunes, para estudiar: 3 h 30',
      'Martes, para estudiar: 2 h',
      'Miércoles, para estudiar: 3 h 30',
      'Jueves, para estudiar: 2 h',
      'Viernes, para estudiar: 3 h 30',
    ])
  })
})
