import { expect, it } from 'vitest'

import { fileKind, mediaType, readEmbed, withPage, withWidth } from './embed-source'

it.each([
  ['![[Unidad 3.pdf]]', { target: 'Unidad 3.pdf', page: 1, width: null, alt: '' }],
  ['![[Unidad 3.pdf#page=4|420]]', { target: 'Unidad 3.pdf', page: 4, width: 420, alt: '' }],
  [
    '![[a/foto.png|El pizarrón]]',
    { target: 'a/foto.png', page: 1, width: null, alt: 'El pizarrón' },
  ],
  [
    '![Pizarrón|300](Adjuntos/mi%20foto.png)',
    { target: 'Adjuntos/mi foto.png', page: 1, width: 300, alt: 'Pizarrón' },
  ],
  ['![](<mi foto.png>)', { target: 'mi foto.png', page: 1, width: null, alt: '' }],
  ['![](100%.png)', { target: '100%.png', page: 1, width: null, alt: '' }],
])('%s', (source, expected) => expect(readEmbed(source)).toEqual(expected))

it('changes the size and the page, and nothing else', () => {
  expect(withWidth('![[a.pdf#page=2]]', 300)).toBe('![[a.pdf#page=2|300]]')
  expect(withWidth('![[a.pdf#page=2|300]]', null)).toBe('![[a.pdf#page=2]]')
  expect(withWidth('![x|80](a.png)', 300)).toBe('![x|300](a.png)')
  expect(withPage('![[a.pdf|300]]', 5)).toBe('![[a.pdf#page=5|300]]')
  expect(withPage('![[a.pdf#page=2]]', 5)).toBe('![[a.pdf#page=5]]')
  expect(withPage('![](a.pdf#page=2)', 5)).toBe('![](a.pdf#page=5)')
})

it('knows what a file is by its name', () => {
  expect(
    ['a.PNG', 'b.pdf', 'c.m4a', 'd.mov', 'e.md', 'f.docx', 'https://x.com/a.png'].map(fileKind),
  ).toEqual(['image', 'pdf', 'audio', 'video', 'note', 'file', 'web'])
  expect(mediaType('a.svg')).toBe('image/svg+xml')
  expect(mediaType('a.docx')).toBe('')
})
