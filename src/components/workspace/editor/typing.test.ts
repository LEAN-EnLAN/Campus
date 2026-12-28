import { ensureSyntaxTree } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, expect, it } from 'vitest'

import { noteLanguage } from './grammar'
import { enterLine, erasePastMarks, eraseRule, typing } from './typing'

const viewOf = (marked: string) => {
  const at = marked.indexOf('|')
  const doc = marked.replace('|', '')
  const state = EditorState.create({
    doc,
    selection: { anchor: at },
    extensions: [noteLanguage, typing],
  })
  ensureSyntaxTree(state, doc.length, 5000)
  const view = new EditorView({ state })
  open.push(view)
  return view
}
const open: EditorView[] = []
afterEach(() => open.splice(0).forEach((view) => view.destroy()))
const shown = ({ state }: EditorView) => {
  const { head } = state.selection.main
  const doc = state.doc.toString()
  return `${doc.slice(0, head)}|${doc.slice(head)}`
}
const type = (view: EditorView, text: string) => {
  for (const letter of text) {
    const { head } = view.state.selection.main
    const own = view.state.facet(EditorView.inputHandler)
    if (own.some((handler) => handler(view, head, head, letter, () => view.state.update({}))))
      continue
    view.dispatch({
      changes: { from: head, insert: letter },
      selection: { anchor: head + 1 },
      userEvent: 'input.type',
    })
  }
}

it('goes on in bold through the spaces, and never shows a mark', () => {
  const view = viewOf('**hola|**')
  type(view, ' ')
  expect(shown(view)).toBe('**hola** |')
  type(view, 'qué tal')
  expect(shown(view)).toBe('**hola qué tal|**')
})

it('Enter on an empty item leaves the list, and what follows is not part of it', () => {
  const view = viewOf('- uno\n- |')
  expect(enterLine(view)).toBe(true)
  expect(shown(view)).toBe('- uno\n\n|')
  expect(enterLine(viewOf('- |'))).toBe(false)
  expect(enterLine(viewOf('- uno\n  - |'))).toBe(false)
})

it('Backspace takes the letter that is seen before the cursor', () => {
  const erase = (marked: string) => {
    const view = viewOf(marked)
    return [erasePastMarks(view), shown(view)]
  }
  // From here the editor's own Backspace goes on.
  expect(erase('**hola**|')).toEqual([false, '**hola|**'])
  expect(erase('a **|hola**')).toEqual([false, 'a |**hola**'])
  expect(erase('x ***h***|')).toEqual([true, 'x |'])
  expect(erase('ver [[Tema 1]]|')).toEqual([true, 'ver Tema 1|'])
  expect(erase('ver [acá](https://utn.edu.ar)|')).toEqual([true, 'ver acá|'])
  expect(erase('hola|')).toEqual([false, 'hola|'])
})

it('Enter leaves titles, formulas and code whole', () => {
  const enter = (marked: string) => {
    const view = viewOf(marked)
    enterLine(view)
    return shown(view)
  }
  expect(enter('## |Título')).toBe('\n## |Título')
  expect(enter('```js|')).toBe('```js\n|\n```')
  expect(enter('```js\na\n```|')).toBe('```js\na\n```|')
  expect(enter('$$|')).toBe('$$|\n\n$$\n')
})

it('Backspace under a rule takes the rule', () => {
  const view = viewOf('a\n\n---\n|b')
  expect(eraseRule(view)).toBe(true)
  expect(shown(view)).toBe('a\n\n|b')
})
