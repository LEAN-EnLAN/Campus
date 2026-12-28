import { expect, it } from 'vitest'

import { answerNote } from '@/domain/citations'
import { talkNote } from '@/domain/script'
import type { FilesAccess } from '@/lib/files/context'

import { findNotes, findPassages, passagesOf } from './find-notes'

it('cuts a note at its headings and skips its properties', () => {
  const contents =
    '---\nmateria: Física\n---\n# Ohm\nV = I · R\n\nVale siempre.\n\n## Unidades\nOhm.'
  expect(passagesOf({ path: 'a.md', contents })).toEqual([
    { path: 'a.md', page: null, heading: 'Ohm', text: 'V = I · R\n\nVale siempre.' },
    { path: 'a.md', page: null, heading: 'Unidades', text: 'Ohm.' },
  ])
})

it('what a model wrote is not given back as a source', async () => {
  const script = talkNote(
    { title: 'Ohm', lines: [{ who: 0, text: 'La ley de Ohm.' }], marks: [0] },
    'Ohm.m4a',
  )
  const notes: Record<string, string> = {
    'Electricidad.md': '# Ley de Ohm\nLa tensión es proporcional a la corriente.',
    'Mía.md': '---\nmateria: Física\n---\n# Ley de Ohm\nLo que dijo la profesora de Ohm.',
    'Respuesta.md': answerNote([{ question: 'Ley de Ohm', text: 'Dice Ohm.' }], []),
    'Guion.md': script,
    // From before they were marked.
    'Guion viejo.md': script.slice(script.indexOf('# Ohm')),
  }
  const files = {
    listDir: () =>
      Promise.resolve(
        Object.keys(notes).map((name) => ({ name, kind: 'file', mtimeMs: 1, size: 1 })),
      ),
    readNote: (path: string) => Promise.resolve({ contents: notes[path]!, mtimeMs: 1 }),
  } as unknown as FilesAccess
  const theirs = ['Electricidad.md', 'Mía.md']
  const found = await findNotes(files, 'ley de Ohm', 2)
  expect(found.map((note) => note.path).sort()).toEqual(theirs)
  const passages = await findPassages(files, 'ley de Ohm', 9)
  expect([...new Set(passages.map((one) => one.path))].sort()).toEqual(theirs)
})
