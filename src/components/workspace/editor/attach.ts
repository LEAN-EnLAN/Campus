import { EditorView } from '@codemirror/view'

import { noteEnv } from './env'
import { listKind, partsOf } from './lines'

/**
 * Files that come into a note: pasted, dropped on it or chosen. Each is kept beside the
 * note first and only then written in it, so a line never points at something that is not
 * there.
 */
export async function attachTo(view: EditorView, files: readonly File[], at?: number) {
  if (files.length === 0 || view.state.readOnly) return
  const sources = await view.state.facet(noteEnv).attach(files)
  if (sources.length === 0 || !view.dom.isConnected) return
  // Where the cursor is by now: writing went on while they were being kept.
  const { doc, selection } = view.state
  const into = doc.lineAt(Math.min(at ?? selection.main.head, doc.length))
  const { indent, quote, list } = partsOf(into.text)
  const blank = into.text.trim() === ''
  let from = blank ? into.from : into.to
  let insert = `${blank ? '' : '\n\n'}${sources.join('\n')}\n`
  if (list && !quote) {
    // In a list they are part of what is being said there, and the list goes on.
    const mark = /^\S+[ \t]+/.exec(list)![0]
    const empty = into.length === indent.length + list.length && into.number > 1
    const inside = sources.map((source) => indent + ' '.repeat(mark.length) + source).join('\n')
    const number = parseInt(list, 10)
    const next =
      listKind(list) === 'number'
        ? list.replace(/^\d+/, String(empty ? number : number + 1))
        : list.replace(/\[[xX]\]/, '[ ]')
    if (empty) from = into.from
    insert = `${empty ? '' : '\n'}${inside}\n${indent}${next}`
  }
  view.dispatch({
    changes: { from, to: into.to, insert },
    selection: { anchor: from + insert.length },
    scrollIntoView: true,
    userEvent: 'input.attach',
  })
  view.focus()
}

const filesOf = (data: DataTransfer | null) => [...(data?.files ?? [])]
const isAddress = (text: string) => /^https?:\/\/\S+$/.test(text)

export const attachments = EditorView.domEventHandlers({
  paste(event, view) {
    const files = filesOf(event.clipboardData)
    const text = event.clipboardData?.getData('text/plain') ?? ''
    // A spreadsheet copies its cells as a picture too: the words are what was meant.
    if (files.length > 0 && text === '') {
      event.preventDefault()
      void attachTo(view, files)
      return true
    }
    // An address over some words makes a link of them.
    const { from, to, empty } = view.state.selection.main
    const words = view.state.sliceDoc(from, to)
    if (empty || !isAddress(text.trim()) || isAddress(words) || words.includes('\n'))
      return false
    event.preventDefault()
    view.dispatch({
      changes: { from, to, insert: `[${words}](${text.trim()})` },
      selection: { anchor: from + words.length + text.trim().length + 4 },
      userEvent: 'input.paste',
    })
    return true
  },
  dragover(event) {
    if (!event.dataTransfer?.types.includes('Files')) return false
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    return true
  },
  drop(event, view) {
    const files = filesOf(event.dataTransfer)
    if (files.length === 0) return false
    event.preventDefault()
    void attachTo(
      view,
      files,
      view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? undefined,
    )
    return true
  },
})
