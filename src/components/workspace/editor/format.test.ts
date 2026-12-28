import { ensureSyntaxTree } from '@codemirror/language'
import { EditorState, type StateCommand } from '@codemirror/state'
import { describe, expect, it } from 'vitest'

import {
  formatsAt,
  insertCallout,
  insertLink,
  insertMath,
  insertRule,
  moveItem,
  setHeading,
  stripMark,
  toggleCodeBlock,
  toggleInline,
  toggleList,
  toggleQuote,
} from './format'
import { noteLanguage } from './grammar'
import { bodyStart } from './lines'

/** `|` is the cursor; `«` and `»` are the ends of a selection. */
function stateOf(marked: string) {
  const from = marked.search(/[|«]/)
  const doc = marked.replace(/[|«»]/g, '')
  const end = marked.replace(/[|«]/g, '').indexOf('»')
  const state = EditorState.create({
    doc,
    selection: { anchor: from, head: end === -1 ? from : end },
    extensions: [noteLanguage],
  })
  ensureSyntaxTree(state, doc.length, 5000)
  return state
}
function after(marked: string, run: StateCommand) {
  let state = stateOf(marked)
  run({ state, dispatch: (tr) => (state = tr.state) })
  const { from, to, empty } = state.selection.main
  const doc = state.doc.toString()
  return empty
    ? `${doc.slice(0, from)}|${doc.slice(from)}`
    : `${doc.slice(0, from)}«${doc.slice(from, to)}»${doc.slice(to)}`
}

describe('inside a line', () => {
  it.each([
    ['El «jacobiano» corrige', 'El **«jacobiano»** corrige'],
    ['El **«jacobiano»** corrige', 'El «jacobiano» corrige'],
    // At a word it takes the word, and the cursor stays on the same letter.
    ['El jaco|biano corrige', 'El **jaco|biano** corrige'],
    ['El **jaco|biano** corrige', 'El jaco|biano corrige'],
    // The spaces a double click brings are left out: `** a**` is not bold.
    ['El« jacobiano »corrige', 'El **«jacobiano»** corrige'],
    // At its end it is a way out, and back in.
    ['El **jacobiano|** corrige', 'El **jacobiano**| corrige'],
    ['El **jacobiano**| corrige', 'El **jacobiano|** corrige'],
    ['hola **|**', 'hola |'],
    ['|', '**«texto»**'],
    ['- |', '- **«texto»**'],
    ['hola |', 'hola **|**'],
    // Each line its own, without the marks of the list.
    ['- «uno\n- dos»', '- **«uno**\n- **dos»**'],
  ])('bold: %s', (before, expected) => {
    expect(after(before, toggleInline('bold'))).toBe(expected)
  })
  it('one inside another', () => {
    expect(after('**«a»**', toggleInline('italic'))).toBe('***«a»***')
    expect(after('«a»', toggleInline('highlight'))).toBe('==«a»==')
  })
  it('a link waits for its address, and an address for its words', () => {
    expect(after('ver «esto»', insertLink)).toBe('ver [esto](https://|)')
    expect(after('«https://utn.edu.ar»', insertLink)).toBe('[|](https://utn.edu.ar)')
  })
})

describe('whole lines', () => {
  it('a title, another level, and back to text', () => {
    expect(after('Lím|ites', setHeading(1))).toBe('# Lím|ites')
    expect(after('# Lím|ites', setHeading(2))).toBe('## Lím|ites')
    expect(after('## Lím|ites', setHeading(2))).toBe('Lím|ites')
    expect(after('- Lím|ites', setHeading(2))).toBe('## Lím|ites')
    expect(after('|', setHeading(1))).toBe('# |')
  })
  it('a list becomes another kind, and stops being one', () => {
    expect(after('«uno\n\ndos»', toggleList('number'))).toBe('1. «uno\n\n2. dos»')
    expect(after('- u|no', toggleList('task'))).toBe('- [ ] u|no')
    expect(after('- [x] u|no', toggleList('task'))).toBe('u|no')
    expect(after('|', toggleList('bullet'))).toBe('- |')
  })
  it('quotes, code, formulas, boxes and rules', () => {
    expect(after('u|no', toggleQuote)).toBe('> u|no')
    expect(after('> u|no', toggleQuote)).toBe('u|no')
    expect(after('|', toggleCodeBlock)).toBe('```\n|\n```\n')
    expect(after('```\nx|\n```', toggleCodeBlock)).toBe('x|')
    expect(after('|', insertMath)).toBe('$$\n|\n$$\n')
    expect(after('vale «x^2»', insertMath)).toBe('vale $«x^2»$')
    expect(after('|', insertCallout('definición'))).toBe('> [!definición]\n> |\n')
    expect(after('hola|', insertRule)).toBe('hola\n\n---\n|')
  })
})

describe('keys', () => {
  it('Backspace at the start of the words takes the mark and leaves the words', () => {
    expect(after('## |Hola', stripMark)).toBe('|Hola')
    expect(after('- [ ] |Hola', stripMark)).toBe('|Hola')
    expect(after('> |Hola', stripMark)).toBe('|Hola')
    expect(after('- a\n  - |b', stripMark)).toBe('- a\n- |b')
    expect(stripMark({ state: stateOf('Ho|la'), dispatch: () => {} })).toBe(false)
  })
  it('Tab goes under the item above, with what hangs from it, and back', () => {
    expect(after('1. a\n2. |b\n   - c', moveItem(1))).toBe('1. a\n   2. |b\n      - c')
    expect(after('1. a\n   2. |b\n      - c', moveItem(-1))).toBe('1. a\n2. |b\n   - c')
    // The first item has nowhere to go, and the focus stays in the note.
    expect(after('- |a', moveItem(1))).toBe('- |a')
    expect(moveItem(1)({ state: stateOf('ho|la'), dispatch: () => {} })).toBe(false)
  })
})

it('says what is on where the cursor is', () => {
  expect(formatsAt(stateOf('- [ ] un **pun|to**'))).toMatchObject({
    inline: { bold: true, italic: false },
    list: 'task',
    heading: 0,
  })
  expect(formatsAt(stateOf('## a|')).heading).toBe(2)
})

it('money is not a formula, and a tag is not a title', () => {
  const names = (doc: string) => {
    const seen: string[] = []
    ensureSyntaxTree(stateOf(`|${doc}`), doc.length, 5000)!.iterate({
      enter: (node) => void seen.push(node.name),
    })
    return seen
  }
  expect(names('cuesta $5 y $6')).not.toContain('InlineMath')
  expect(names('vale $x^2$ siempre')).toContain('InlineMath')
  expect(names('$$\n\\frac{a}{b}\n$$')).toContain('MathBlock')
  // A minus at the start of a line is not a list.
  expect(names('hola\n$$\na\n- b\n$$\n- c').filter((n) => n === 'ListItem')).toHaveLength(1)
  expect(names('vale $$x$$ y $$y$$')).toContain('DisplayMath')
  expect(names('#parcial y [[Derivadas]]')).toEqual(expect.arrayContaining(['Tag', 'WikiLink']))
  expect(names('![[Unidad 3.pdf]]')).toContain('WikiEmbed')
  expect(names('Título\n---')).not.toContain('SetextHeading2')
})

describe('where the text starts', () => {
  const start = (text: string, title = 'Nota') => {
    const doc = EditorState.create({ doc: text }).doc
    return text.slice(bodyStart(doc, title))
  }
  it.each([
    ['hola', 'hola'],
    ['---\ndate: 2026-12-27\n---\n\nhola', 'hola'],
    ['---\ndate: 2026-12-27\n---\n\n# Nota\n\nhola', 'hola'],
    ['# Nota\nhola', 'hola'],
    ['# Otra\nhola', '# Otra\nhola'],
    // No line to write in after it: it is shown as it is.
    ['---\na: b\n---', '---\na: b\n---'],
    ['# Nota', '# Nota'],
    // A rule and a text, not properties.
    ['---\nhola', '---\nhola'],
  ])('%j', (text, body) => expect(start(text)).toBe(body))
})
