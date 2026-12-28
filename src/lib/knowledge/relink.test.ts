import { expect, it } from 'vitest'

import { extractNoteMeta } from './markdown-meta'
import { linksInto, relinked, relinksFor } from './relink'
import { VaultIndex } from './vault-index'

const move = (notes: Record<string, string>, from: string, to: string) => {
  const index = new VaultIndex()
  for (const [path, text] of Object.entries(notes)) index.upsert(path, text)
  const resolve = (_: string, target: string) => {
    const found = index.resolve(target)
    return found.status === 'resolved' ? found.path : null
  }
  const links = linksInto(index, (path) => path === from, resolve)
  index.rename(from, to)
  const moved = (path: string) => (path === from ? to : path)
  return relinksFor(links, moved, resolve).map(({ path, targets }) => {
    const text = notes[path === to ? from : path]!
    return [path, relinked(text, extractNoteMeta(path, text).links, targets)]
  })
}

it('writes the new name where the old one was, and nothing else', () => {
  expect(
    move(
      {
        'Límites.md': '',
        'a.md': 'Ver [[Límites]], [[Límites|acá]], [[Límites#Uno]] y `[[Límites]]`. [[Otra]]',
        'b.md': 'nada',
      },
      'Límites.md',
      'Límites y continuidad.md',
    ),
  ).toEqual([
    [
      'a.md',
      'Ver [[Límites y continuidad]], [[Límites y continuidad|acá]], [[Límites y continuidad#Uno]] y `[[Límites]]`. [[Otra]]',
    ],
  ])
})

it('a link by its title, or a note that only changed folder, is left as it is', () => {
  const notes = { 'x.md': '# Límites', 'a.md': '[[Límites]] [[x]]' }
  expect(move(notes, 'x.md', 'Mat/x.md')).toEqual([])
  expect(move(notes, 'x.md', 'y.md')).toEqual([['a.md', '[[Límites]] [[y]]']])
})

it('says where it is when there is another with that name', () => {
  expect(move({ 'A/p.md': '', 'B/q.md': '', 'n.md': '[[p]]' }, 'A/p.md', 'A/q.md')).toEqual([
    ['n.md', '[[A/q]]'],
  ])
})
