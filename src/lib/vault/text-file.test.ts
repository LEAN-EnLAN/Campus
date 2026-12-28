import { describe, expect, it } from 'vitest'

import { decodeText, extensionOf, isTextName } from './text-file'

/** What decides that a PDF is never a note. The same cases as `text.rs`. */

describe('by its name', () => {
  it.each([
    'Unidad 3.pdf',
    'Mat/Unidad.PDF',
    'a.docx',
    'a.pptx',
    'a.m4a',
    'a.png',
    'a.md.zip',
    'Mat\\a.pdf',
    'a.unknown',
  ])('%s is not a note', (name) => expect(isTextName(name)).toBe(false))

  it.each([
    'a.md',
    'Mat.pdf/a.TXT',
    'tp.py',
    'Resumen',
    'Clase 1.5',
    '.notas',
    'Parcial 2.',
    'La vida. Y otras',
  ])('%s can be one', (name) => expect(isTextName(name)).toBe(true))

  it('says the extension in lower case, or that there is none', () => {
    expect(extensionOf('Mat/Unidad.PDF')).toBe('pdf')
    expect(extensionOf('Clase 1.5')).toBeNull()
  })
})

describe('by its bytes', () => {
  it('is exact or nothing: no guessed encoding, the BOM stays', () => {
    const bytes = (text: string) => new Uint8Array(Buffer.from(text, 'latin1'))
    expect(decodeText(bytes('\xef\xbb\xbfhola\r\n'))).toBe('\ufeffhola\r\n')
    expect(decodeText(bytes('canci\xf3n'))).toBeNull()
    expect(decodeText(bytes('a\0b'))).toBeNull()
    expect(decodeText(bytes(''))).toBe('')
  })
})
