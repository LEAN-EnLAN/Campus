import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { KanbanBoard, type KanbanBoardProps } from './kanban-board'

// jsdom has no layout, and nothing to observe.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  },
)

type Move = Parameters<NonNullable<KanbanBoardProps<{ id: string }>['onMove']>>[0]

function mount() {
  const onMove = vi.fn<(move: Move) => void>()
  function Board() {
    const [cards, setCards] = useState<Record<string, string[]>>({
      a: ['uno', 'dos'],
      b: ['tres'],
    })
    return (
      <KanbanBoard
        columns={['a', 'b'].map((id) => ({
          id,
          name: `Columna ${id}`,
          cards: cards[id]!.map((card) => ({ id: card })),
        }))}
        renderCard={(card) => card.id}
        onMove={(move) => {
          onMove(move)
          setCards((now) => ({
            ...now,
            [move.from]: now[move.from]!.filter((id) => id !== move.cardId),
            [move.to]: [
              ...now[move.to]!.slice(0, move.index),
              move.cardId,
              ...now[move.to]!.slice(move.index),
            ],
          }))
        }}
      />
    )
  }
  render(<Board />)
  return onMove
}
const card = (name: string) => screen.getByRole('button', { name })
const column = (name: string) => screen.getByRole('region', { name })

afterEach(() => vi.useRealTimers())

describe('with the keyboard', () => {
  it('carries a card to the end of another column without losing the focus', async () => {
    const onMove = mount()
    const user = userEvent.setup()
    card('uno').focus()

    await user.keyboard(' ')
    expect(card('uno')).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(within(column('Columna b')).getByRole('button', { name: 'uno' })).toHaveFocus()
    expect(screen.getByRole('status')).toHaveTextContent('Columna b, posición 1 de 2.')
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('status')).toHaveTextContent('Posición 2 de 2.')

    await user.keyboard(' ')
    expect(onMove).toHaveBeenCalledWith({ cardId: 'uno', from: 'a', to: 'b', index: 1 })
    expect(within(column('Columna b')).getByRole('button', { name: 'uno' })).toHaveFocus()
  })

  it('puts it back with Escape', async () => {
    const onMove = mount()
    const user = userEvent.setup()
    card('dos').focus()
    await user.keyboard(' {ArrowRight}{Escape}')
    expect(within(column('Columna a')).getByRole('button', { name: 'dos' })).toHaveFocus()
    expect(onMove).not.toHaveBeenCalled()
  })
})

describe('with a finger', () => {
  const touch = { pointerType: 'touch', button: 0, clientX: 10, clientY: 10 }
  const inHand = () => document.querySelector('.board-card-floating')

  it('holding picks the card up', () => {
    vi.useFakeTimers()
    mount()
    fireEvent.pointerDown(card('uno'), touch)
    expect(inHand()).toBeNull()
    act(() => vi.advanceTimersByTime(300))
    expect(inHand()).toHaveTextContent('uno')
  })

  it('moving first is scrolling', () => {
    vi.useFakeTimers()
    mount()
    fireEvent.pointerDown(card('uno'), touch)
    fireEvent.pointerMove(window, { ...touch, clientY: 60 })
    act(() => vi.advanceTimersByTime(300))
    expect(inHand()).toBeNull()
  })
})
