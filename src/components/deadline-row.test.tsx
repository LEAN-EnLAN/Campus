import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { AcademicItem } from '@/domain/types'

import { DeadlineRow } from './deadline-row'

const item: AcademicItem = {
  id: 'p1',
  curriculumSubjectId: null,
  kind: 'midterm',
  title: 'Parcial SO editado 1794627566315',
  startsAt: null,
  dueAt: new Date(2026, 10, 22, 18, 30).toISOString(),
  status: 'open',
  notes: null,
}

function mount() {
  return render(
    <DeadlineRow
      item={item}
      onToggle={vi.fn()}
      onShare={vi.fn()}
      onDownloadIcs={vi.fn()}
      onEdit={vi.fn()}
      onDelete={vi.fn()}
    />,
  )
}

describe('DeadlineRow', () => {
  it('names every action after the item', () => {
    mount()

    for (const name of [
      'Marcar Parcial SO editado 1794627566315 como hecho',
      'Copiar Parcial SO editado 1794627566315 para WhatsApp',
      'Descargar .ics de Parcial SO editado 1794627566315',
      'Editar Parcial SO editado 1794627566315',
      'Eliminar Parcial SO editado 1794627566315',
    ]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
  })

  // jsdom has no layout: this pins the rules, the browser proves the result.
  it('is one button in a narrow row, and long tokens break', () => {
    const { container } = mount()

    expect(container.firstElementChild).toHaveClass('@container')
    const icons = screen.getByRole('button', { name: `Editar ${item.title}` }).parentElement
    expect(icons).toHaveClass('@max-md:hidden')
    const more = screen.getByRole('button', { name: `Más acciones de ${item.title}` })
    expect(more.parentElement).toHaveClass('@md:hidden')
    expect(screen.getByText(item.title)).toHaveClass('wrap-anywhere')
  })
})
