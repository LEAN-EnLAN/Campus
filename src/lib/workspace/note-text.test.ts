import { describe, expect, it } from 'vitest'

import { NoteText } from './note-text'

/** The editor speaks `\n`; the file keeps speaking whatever it did. */

const edited = (file: string, change: (text: string) => string) => {
  const note = new NoteText(file)
  return note.rewritten(change(note.text))
}

describe('NoteText', () => {
  it.each(['', 'a', 'a\r\nb\r\n', '\ufeffa\r\n', 'a\r\nb\nc\r', '\n\r\n\r'])(
    'unedited, %j is the same file byte for byte',
    (file) => expect(edited(file, (text) => text)).toBe(file),
  )

  it('shows neither the BOM nor the carriage returns', () => {
    expect(new NoteText('\ufeffa\r\nb').text).toBe('a\nb')
  })

  it('writes new lines the way the file does, with its BOM', () => {
    expect(edited('\ufeffa\r\nb', (t) => t + '\nc')).toBe('\ufeffa\r\nb\r\nc')
    expect(edited('a\nb', (t) => t + '\nc')).toBe('a\nb\nc')
  })

  it('with mixed endings, only the edited stretch takes the usual one', () => {
    const file = 'uno\r\ndos\ntres\r\ncuatro\r\ncinco\n'
    expect(edited(file, (t) => t.replace('tres', 'tres\ny medio'))).toBe(
      'uno\r\ndos\ntres\r\ny medio\r\ncuatro\r\ncinco\n',
    )
    expect(edited(file, (t) => t.replace('dos\n', ''))).toBe('uno\r\ntres\r\ncuatro\r\ncinco\n')
  })

  it('survives emptying it and a pasted NUL', () => {
    expect(edited('a\r\nb\n', () => '')).toBe('')
    expect(edited('a\n', (t) => t + 'x\0y')).toBe('a\nxy')
  })
})
