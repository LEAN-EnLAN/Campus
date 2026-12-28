import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { NoteShelf, shelfOf } from './note-shelf'

const note = (path: string) => ({ path, title: '', headings: [] })
const NOTES = [
  'Suelta.md',
  'Análisis/Unidad 10.md',
  'Análisis/Unidad 2.md',
  'Análisis/Parciales/2024.md',
  'Física/Óptica.md',
].map(note)

it('groups by the folder right here, counting everything inside it', () => {
  const { folders, loose } = shelfOf(NOTES, '')
  expect(folders.map((f) => [f.name, f.notes.length])).toEqual([
    ['Análisis', 3],
    ['Física', 1],
  ])
  expect(loose.map((n) => n.path)).toEqual(['Suelta.md'])
  // "Unidad 2" before "Unidad 10".
  expect(shelfOf(NOTES, 'Análisis').loose.map((n) => n.path)).toEqual([
    'Análisis/Unidad 2.md',
    'Análisis/Unidad 10.md',
  ])
})

it('goes in and out of a folder with the focus where the student is', async () => {
  const user = userEvent.setup()
  const onOpen = vi.fn()
  const onNew = vi.fn()
  render(
    <NoteShelf
      notes={NOTES}
      written={(path) => (path === 'Física/Óptica.md' ? 9 : 1)}
      excerpt={(path) => [`Dice ${path}`]}
      onOpen={onOpen}
      onNew={onNew}
    />,
  )
  // The last one written first, with its own words, wherever it is.
  const sheets = screen.getAllByRole('listitem').map((item) => item.textContent)
  expect(sheets.slice(0, 2)).toEqual(['Nota nueva', 'ÓpticaDice Física/Óptica.md'])

  await user.click(screen.getByRole('button', { name: 'Análisis, 3 notas' }))
  expect(screen.getByRole('button', { name: 'Volver' })).toHaveFocus()
  await user.click(screen.getByRole('button', { name: 'Nota nueva' }))
  expect(onNew).toHaveBeenCalledWith('Análisis')
  await user.click(screen.getByRole('button', { name: 'Unidad 2' }))
  expect(onOpen).toHaveBeenCalledWith('Análisis/Unidad 2.md')

  await user.click(screen.getByRole('button', { name: 'Volver' }))
  expect(screen.getByRole('button', { name: /Análisis/ })).toHaveFocus()
})
