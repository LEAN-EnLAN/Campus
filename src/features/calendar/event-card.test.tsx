import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { AcademicItem } from '@/domain/types'

import { EventCard } from './event-card'

const NOW = new Date(2026, 9, 20, 10)
const parcial: AcademicItem = {
  id: 'p1',
  curriculumSubjectId: null,
  kind: 'midterm',
  title: 'Parcial 1',
  startsAt: null,
  dueAt: new Date(2026, 9, 23, 18, 30).toISOString(),
  status: 'open',
  notes: null,
}

function mount(item: AcademicItem | null = parcial) {
  const props = { onClose: vi.fn(), onToggle: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn() }
  render(<EventCard item={item} subject="Álgebra" now={NOW} {...props} />)
  return { ...props, user: userEvent.setup() }
}

describe('the calendar event card', () => {
  it('is a modal dialog named after the item, with every action inside it', () => {
    mount()

    const dialog = screen.getByRole('dialog', { name: 'Parcial 1' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    // Bounded by the viewport and scrolling inside, never past its edge.
    expect(dialog.className).toMatch(/max-h-/)
    expect(dialog.className).toMatch(/overflow-y-auto/)
    for (const name of ['Marcar como hecho', 'Editar', 'Eliminar', 'Cerrar'])
      expect(within(dialog).getByRole('button', { name })).toBeInTheDocument()
  })

  it('says what, when, and how far away', () => {
    mount()

    expect(screen.getByText('Parcial · Álgebra')).toBeInTheDocument()
    expect(screen.getByText(/viernes, 23 de octubre, 18:30/)).toBeInTheDocument()
    expect(screen.getByText('En 3 días')).toBeInTheDocument()
  })

  it.each([
    ['Marcar como hecho', 'onToggle', [parcial, true]],
    ['Editar', 'onEdit', [parcial]],
    ['Eliminar', 'onDelete', [parcial]],
  ] as const)('closes itself and hands over on "%s"', async (name, handler, args) => {
    const { user, ...props } = mount()

    await user.click(screen.getByRole('button', { name }))
    expect(props.onClose).toHaveBeenCalled()
    expect(props[handler]).toHaveBeenCalledWith(...args)
  })

  it('closes with Escape and with its own button', async () => {
    const { onClose, user } = mount()

    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('renders nothing while closed', () => {
    mount(null)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
