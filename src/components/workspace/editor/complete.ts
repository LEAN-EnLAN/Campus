import {
  autocompletion,
  pickedCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete'
import type { EditorState, StateCommand } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import {
  Code,
  File,
  FolderOpen,
  Heading1,
  Heading2,
  Heading3,
  Image,
  Link,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  NotebookText,
  Paperclip,
  Quote,
  Sigma,
  Table,
  type LucideIcon,
} from 'lucide-react'

import { openCard } from './card-state'
import { CALLOUTS } from './callouts'
import { fileKind } from './embed-source'
import { noteEnv } from './env'
import {
  insertCallout,
  insertLink,
  insertMath,
  insertRule,
  insertTable,
  insertText,
  setHeading,
  toggleCodeBlock,
  toggleList,
  toggleQuote,
} from './format'
import { iconOf } from './icons'

/** What comes up while writing: `[[` for the notes and files there are, `/` for what can be put in. */

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

type Choice = Completion & { Icon: LucideIcon }

const MOST = 40

export function linkChoices(context: CompletionContext): CompletionResult | null {
  // Only right after `[[`: a note is prose, and suggestions on any word would be in the way.
  const before = context.matchBefore(/!?\[\[[^\][\n|]*/)
  if (!before) return null
  const embed = before.text.startsWith('!')
  const from = before.from + (embed ? 3 : 2)
  const query = fold(context.state.sliceDoc(from, context.pos))
  const found = context.state
    .facet(noteEnv)
    .targets()
    .filter(({ label, name = '' }) => fold(`${label}\n${name}`).includes(query))
    // To show in the note a file is what is meant; to link, another note.
    .sort((a, b) => Number(b.kind === 'file') - Number(a.kind === 'file'))
  if (!embed)
    found.reverse().sort((a, b) => Number(a.kind === 'file') - Number(b.kind === 'file'))
  return {
    from,
    filter: false,
    // At once: Enter comes right behind the last letter.
    update: (_result, _from, _to, now) => linkChoices(now),
    options: found.slice(0, MOST).map((target): Choice => ({
      label: target.label,
      detail: target.detail,
      Icon:
        target.kind === 'note'
          ? NotebookText
          : fileKind(target.label) === 'image'
            ? Image
            : File,
      apply: (view, completion, start, end) => {
        const link = target.link()
        const closed = view.state.sliceDoc(end, end + 2) === ']]'
        view.dispatch({
          changes: { from: start, to: end, insert: `${link}${closed ? '' : ']]'}` },
          selection: { anchor: start + link.length + 2 },
          annotations: pickedCompletion.of(completion),
          userEvent: 'input.complete',
        })
      },
    })),
  }
}

/** A formula or a link that was just put in, open to be written. */
export function runAndOpen(command: StateCommand) {
  return (view: EditorView) => {
    const before = view.state.selection.main.from
    if (!command(view)) return false
    const at = view.state.selection.main.from
    view.dispatch({ effects: openCard.of(Math.max(before, at - 1)) })
    return true
  }
}

interface Insert {
  label: string
  /** Other words for it. */
  words?: string
  Icon: LucideIcon
  run: (view: EditorView) => unknown
}

/** `pick` opens the system's file chooser: only the page can do that. */
export const insertsFor = (pick: (() => void) | null): Insert[] => [
  ...(pick
    ? [
        {
          label: 'Archivo',
          words: 'adjuntar foto imagen pdf audio video subir',
          Icon: Paperclip,
          run: () => pick(),
        },
        {
          label: 'De mi carpeta',
          words: 'material adjuntar existente embeber',
          Icon: FolderOpen,
          run: insertText('![['),
        },
      ]
    : []),
  { label: 'Título', words: 'h1 encabezado', Icon: Heading1, run: setHeading(1) },
  { label: 'Subtítulo', words: 'h2 encabezado', Icon: Heading2, run: setHeading(2) },
  { label: 'Apartado', words: 'h3 encabezado titulo', Icon: Heading3, run: setHeading(3) },
  { label: 'Lista', words: 'puntos viñetas', Icon: List, run: toggleList('bullet') },
  {
    label: 'Lista numerada',
    words: 'numeros pasos',
    Icon: ListOrdered,
    run: toggleList('number'),
  },
  {
    label: 'Tareas',
    words: 'pendientes checklist casillas',
    Icon: ListTodo,
    run: toggleList('task'),
  },
  {
    label: 'Fórmula',
    words: 'matematica latex ecuacion',
    Icon: Sigma,
    run: runAndOpen(insertMath),
  },
  { label: 'Tabla', words: 'cuadro columnas', Icon: Table, run: insertTable },
  { label: 'Código', words: 'programa bloque', Icon: Code, run: toggleCodeBlock },
  { label: 'Cita', words: 'quote', Icon: Quote, run: toggleQuote },
  { label: 'Enlace', words: 'link web url', Icon: Link, run: runAndOpen(insertLink) },
  { label: 'Otra nota', words: 'enlace link wiki', Icon: NotebookText, run: insertText('[[') },
  { label: 'Línea', words: 'separador regla', Icon: Minus, run: insertRule },
  ...CALLOUTS.map(({ kind, label, Icon }) => ({
    label,
    words: 'recuadro callout',
    Icon,
    run: insertCallout(kind),
  })),
]

const slashChoices =
  (inserts: readonly Insert[]) =>
  (context: CompletionContext): CompletionResult | null => {
    const again = slashChoices(inserts)
    const before = context.matchBefore(/(?:^|\s)\/[\p{L}\d]*$/u)
    if (!before) return null
    const from = before.from + before.text.indexOf('/')
    const query = fold(context.state.sliceDoc(from + 1, context.pos))
    const rank = ({ label, words = '' }: Insert) =>
      fold(label).startsWith(query) ? 0 : fold(`${label} ${words}`).includes(query) ? 1 : 2
    const options = inserts
      .map((insert) => ({ insert, at: rank(insert) }))
      .filter(({ at }) => at < 2)
      .sort((a, b) => a.at - b.at)
      .map(({ insert }): Choice => ({
        label: insert.label,
        Icon: insert.Icon,
        apply: (view, completion, start, end) => {
          view.dispatch({
            changes: { from: start, to: end },
            annotations: pickedCompletion.of(completion),
            userEvent: 'input.complete',
          })
          insert.run(view)
        },
      }))
    // Nothing by that name: it was a slash.
    return options.length === 0
      ? null
      : {
          from,
          options,
          filter: false,
          update: (_result, _from, _to, now) => again(now),
        }
  }

const draw = (completion: Completion, _state: EditorState) => {
  const { Icon } = completion as Choice
  const holder = document.createElement('span')
  holder.className = 'md-choice'
  holder.append(iconOf(Icon))
  return holder
}

export const suggestions = (pick: (() => void) | null) => {
  const slash = slashChoices(insertsFor(pick))
  return autocompletion({
    override: [linkChoices, slash],
    icons: false,
    addToOptions: [{ render: draw, position: 20 }],
    tooltipClass: () => 'md-choices',
    interactionDelay: 0,
    activateOnTypingDelay: 0,
    maxRenderedOptions: MOST,
  })
}
