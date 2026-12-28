import { syntaxTree } from '@codemirror/language'
import { StateField, type EditorState, type Transaction } from '@codemirror/state'
import {
  type EditorView,
  keymap,
  showTooltip,
  type Tooltip,
  type TooltipView,
} from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'
import { ArrowUpRight, Check, FilePlus, Unlink } from 'lucide-react'

import { drawFormula, loadFormulas } from '@/lib/formula'

import { closeCard, openCard } from './card-state'
import { noteEnv, reading } from './env'
import { texOf } from './formulas'
import { button } from './icons'
import { wikiParts } from './live'

/**
 * What a link or a formula says, in a small card under it. The note shows how they read
 * and never how they are written, so this is where that is changed.
 */
const MATH = new Set(['InlineMath', 'DisplayMath', 'MathBlock'])
const LINKS = new Set(['Link', 'WikiLink', 'URL', 'Autolink'])

interface Card {
  at: number
  math: boolean
  tooltip: Tooltip
}

function nodeAt(state: EditorState, at: number, names: ReadonlySet<string>): SyntaxNode | null {
  let found: SyntaxNode | null = null
  for (const side of [1, -1] as const) {
    for (
      let node: SyntaxNode | null = syntaxTree(state).resolveInner(at, side);
      node;
      node = node.parent
    )
      if (names.has(node.name)) found = node
    if (found) return found
  }
  return null
}

function cardAt(state: EditorState, at: number, focus: boolean): Card | null {
  const formula = nodeAt(state, at, MATH)
  const node = formula ?? nodeAt(state, at, LINKS)
  if (!node || (node.name === 'Link' && !node.getChild('URL'))) return null
  return {
    at: node.from,
    math: formula !== null,
    tooltip: {
      pos: node.from,
      create: (view) => (formula ? mathCard(view) : linkCard(view, focus)),
    },
  }
}

function next(card: Card | null, tr: Transaction): Card | null {
  const { state } = tr
  for (const effect of tr.effects) {
    if (effect.is(closeCard)) return null
    if (effect.is(openCard)) return cardAt(state, effect.value, true)
  }
  if (tr.isUserEvent('select.pointer')) {
    const { main } = state.selection
    const on = main.empty && !state.facet(reading) && nodeAt(state, main.head, LINKS)
    if (!on) return null
    return card && card.at === on.from ? card : cardAt(state, main.head, false)
  }
  if (!card) return null
  const at = tr.changes.mapPos(card.at, 1)
  const node = nodeAt(state, at, card.math ? MATH : LINKS)
  if (!node) return null
  if (!card.math && tr.selection) {
    const { from, to } = state.selection.main
    if (from < node.from || to > node.to) return null
  }
  if (node.from === card.at) return card
  return { ...card, at: node.from, tooltip: { ...card.tooltip, pos: node.from } }
}

const cardField = StateField.define<Card | null>({
  create: () => null,
  update: next,
  provide: (field) => showTooltip.from(field, (card) => card?.tooltip ?? null),
})

const box = (name: string) => {
  const dom = document.createElement('div')
  dom.className = `md-card ${name}`
  return dom
}
const current = (view: EditorView, names: ReadonlySet<string>) => {
  const card = view.state.field(cardField, false)
  return card ? nodeAt(view.state, card.at, names) : null
}
const close = (view: EditorView, at: number) => {
  view.dispatch({ effects: closeCard.of(null), selection: { anchor: at } })
  view.focus()
}

// ---------------------------------------------------------------- links

function linkCard(view: EditorView, focus: boolean): TooltipView {
  const dom = box('md-card-link')
  const node = current(view, LINKS)
  if (!node) return { dom }
  const env = view.state.facet(noteEnv)
  const source = view.state.sliceDoc(node.from, node.to)

  /** Its words stay, and lead nowhere. */
  const unlink = () => {
    const now = current(view, LINKS)
    if (!now) return
    const text = view.state.sliceDoc(now.from, now.to)
    const words =
      now.name === 'WikiLink'
        ? text.slice(wikiParts(text).shown, -2)
        : (/^\[([^\]]*)\]/.exec(text)?.[1] ?? text)
    view.dispatch({
      changes: { from: now.from, to: now.to, insert: words },
      selection: { anchor: now.from + words.length },
      effects: closeCard.of(null),
      userEvent: 'input.format',
    })
    view.focus()
  }

  if (node.name === 'WikiLink') {
    const { target } = wikiParts(source)
    const missing = env.link(target).status === 'missing'
    const go = document.createElement('button')
    go.type = 'button'
    go.className = 'md-card-go'
    go.textContent = missing ? `Crear «${target}»` : target
    go.addEventListener('click', () => env.follow(target))
    dom.append(
      go,
      button(missing ? FilePlus : ArrowUpRight, missing ? 'Crear' : 'Abrir', () =>
        env.follow(target),
      ),
      button(Unlink, 'Quitar el enlace', unlink),
    )
    return { dom }
  }

  const url = node.name === 'Link' ? node.getChild('URL')! : node
  const address = document.createElement('input')
  address.type = 'text'
  address.inputMode = 'url'
  address.spellcheck = false
  address.value = view.state.sliceDoc(url.from, url.to)
  address.setAttribute('aria-label', 'Dirección')
  const save = () => {
    const now = current(view, LINKS)
    const place = now?.name === 'Link' ? now.getChild('URL') : now
    // Inside a link a space or a bracket would end it.
    const value = address.value.trim().replace(/[\s()<>]/g, encodeURIComponent)
    if (!place || !value) return
    const insert = /^(?:[a-z][a-z\d+.-]*:|[/#.])/i.test(value) ? value : `https://${value}`
    if (view.state.sliceDoc(place.from, place.to) === insert) return
    view.dispatch({
      changes: { from: place.from, to: place.to, insert },
      userEvent: 'input.format',
    })
  }
  address.addEventListener('change', save)
  address.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return
    event.preventDefault()
    if (event.key === 'Enter') save()
    close(view, current(view, LINKS)?.to ?? view.state.selection.main.head)
  })
  dom.append(
    address,
    button(ArrowUpRight, 'Abrir', () => {
      save()
      env.follow(address.value.trim())
    }),
    button(Unlink, 'Quitar el enlace', unlink),
  )
  return {
    dom,
    mount: () => {
      if (!focus) return
      // It is not in its place yet: going to it would take the page away.
      address.focus({ preventScroll: true })
      address.select()
    },
  }
}

// ---------------------------------------------------------------- formulas

/** What is looked for most. `|` is where one goes on writing. */
const PIECES: readonly [name: string, tex: string, shown: string][] = [
  ['Fracción', '\\frac{|}{}', '\\frac{a}{b}'],
  ['Potencia', '^{|}', 'x^n'],
  ['Subíndice', '_{|}', 'x_n'],
  ['Raíz', '\\sqrt{|}', '\\sqrt{x}'],
  ['Integral', '\\int_{|}^{} ', '\\int'],
  ['Sumatoria', '\\sum_{|}^{} ', '\\sum'],
  ['Límite', '\\lim_{| \\to } ', '\\lim'],
  ['Derivada parcial', '\\frac{\\partial |}{\\partial x}', '\\partial'],
  ['Vector', '\\vec{|}', '\\vec{v}'],
  ['Matriz', '\\begin{pmatrix} | & \\\\ & \\end{pmatrix}', '\\begin{pmatrix}a&b\\end{pmatrix}'],
]

function mathCard(view: EditorView): TooltipView {
  const dom = box('md-card-math')
  const node = current(view, MATH)
  if (!node) return { dom }
  const block = node.name === 'MathBlock'
  const field = document.createElement('textarea')
  field.rows = 1
  field.spellcheck = false
  field.value = texOf(view.state.sliceDoc(node.from, node.to))
  field.setAttribute('aria-label', 'Fórmula')
  field.placeholder = '\\frac{a}{b}'

  const write = () => {
    const now = current(view, MATH)
    if (!now) return
    // A sign would end it, and among words so would a new line.
    const tex = block
      ? field.value.replaceAll('$$', '')
      : field.value.replace(/\$/g, '').replace(/\s+/g, ' ').trim()
    if (!block && !tex) return
    const sign = now.name === 'DisplayMath' ? '$$' : '$'
    const insert = block ? `$$\n${tex}\n$$` : sign + tex + sign
    if (view.state.sliceDoc(now.from, now.to) === insert) return
    view.dispatch({ changes: { from: now.from, to: now.to, insert }, userEvent: 'input.type' })
  }
  let done = false
  const finish = (focus: boolean) => {
    if (done) return
    done = true
    const now = current(view, MATH)
    if (!now) return
    const empty = field.value.trim() === ''
    const { doc } = view.state
    // Nothing was written: nothing stays.
    const to = empty && block ? Math.min(now.to + 1, doc.length) : now.to
    const after = block && !empty ? Math.min(now.to + 1, doc.length) : now.to
    view.dispatch({
      effects: closeCard.of(null),
      ...(empty ? { changes: { from: now.from, to }, userEvent: 'delete' } : {}),
      ...(focus ? { selection: { anchor: empty ? now.from : after } } : {}),
    })
    if (focus) view.focus()
  }
  field.addEventListener('input', write)
  field.addEventListener('keydown', (event) => {
    const ends = event.key === 'Enter' && (!block || event.metaKey || event.ctrlKey)
    if (!ends && event.key !== 'Escape') return
    event.preventDefault()
    finish(true)
  })
  dom.addEventListener('focusout', (event) => {
    if (!dom.contains(event.relatedTarget as Node | null)) finish(false)
  })

  const row = document.createElement('div')
  row.className = 'md-card-row'
  row.append(
    field,
    button(Check, 'Listo', () => finish(true)),
  )
  const pieces = document.createElement('div')
  pieces.className = 'md-card-pieces'
  for (const [name, tex, shown] of PIECES) {
    const piece = document.createElement('button')
    piece.type = 'button'
    piece.title = name
    piece.setAttribute('aria-label', name)
    piece.textContent = shown
    void loadFormulas().then(() => {
      const html = drawFormula(shown, false)
      if (html !== null) piece.innerHTML = html
    })
    piece.addEventListener('mousedown', (event) => event.preventDefault())
    piece.addEventListener('click', () => {
      const { selectionStart: from, selectionEnd: to, value } = field
      const [before = '', after = ''] = tex.split('|')
      const said = value.slice(from, to)
      field.setRangeText(before + said + after, from, to)
      field.selectionStart = field.selectionEnd = from + before.length + said.length
      field.focus()
      write()
    })
    pieces.append(piece)
  }
  dom.append(row, pieces)
  return {
    dom,
    mount: () => {
      field.focus({ preventScroll: true })
      field.select()
    },
  }
}

export const cards = [
  cardField,
  keymap.of([
    {
      key: 'Escape',
      run: (view) => {
        if (!view.state.field(cardField)) return false
        view.dispatch({ effects: closeCard.of(null) })
        return true
      },
    },
  ]),
]
