import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { MoreMenu } from './more-menu'

/** jsdom has no popovers: this is what the browser says when one opens or closes. */
function toggle(menu: HTMLElement, newState: 'open' | 'closed') {
  for (const type of ['beforetoggle', 'toggle'])
    fireEvent(menu, Object.assign(new Event(type), { newState }))
}

it('is empty until it opens, says each action with its row, and moves with the arrows', async () => {
  const onEdit = vi.fn()
  const onDelete = vi.fn()
  const { container } = render(
    <MoreMenu
      label="Más acciones de TP 1"
      actions={[
        { label: 'Editar', name: 'Editar TP 1', icon: null, onSelect: onEdit },
        {
          label: 'Eliminar',
          name: 'Eliminar TP 1',
          icon: null,
          onSelect: onDelete,
          danger: true,
        },
      ]}
    />,
  )
  const menu = container.querySelector<HTMLElement>('[popover]')!
  expect(menu).toBeEmptyDOMElement()

  toggle(menu, 'open')
  const rows = within(menu).getAllByRole('button', { hidden: true })
  expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([
    'Editar TP 1',
    'Eliminar TP 1',
  ])
  expect(rows[0]).toHaveFocus()
  const user = userEvent.setup()
  await user.keyboard('{ArrowDown}')
  expect(rows[1]).toHaveFocus()
  await user.keyboard('{ArrowDown}{Enter}')
  expect(onEdit).toHaveBeenCalledOnce()
  expect(onDelete).not.toHaveBeenCalled()

  toggle(menu, 'closed')
  expect(menu).toBeEmptyDOMElement()
  expect(screen.getByRole('button', { name: 'Más acciones de TP 1' })).toBeInTheDocument()
})

it('is nothing when there is nothing to do', () => {
  const { container } = render(<MoreMenu label="Más" actions={[]} />)
  expect(container).toBeEmptyDOMElement()
})
