import { type EditorView, WidgetType } from '@codemirror/view'

import { drawFormula, formulasLoaded, loadFormulas } from '@/lib/formula'

import { openCard } from './card-state'

/** The TeX of a formula as it is written in a note, without its signs. */
export const texOf = (source: string) =>
  source.startsWith('$$')
    ? source
        .slice(2)
        .replace(/\$\$\s*$/, '')
        .trim()
    : source.slice(1, -1)

/** A formula in place of its TeX. A click opens what it says (see cards.ts). */
export class FormulaWidget extends WidgetType {
  readonly tex: string
  readonly block: boolean
  readonly selected: boolean
  constructor(tex: string, block: boolean, selected = false) {
    super()
    this.tex = tex
    this.block = block
    this.selected = selected
  }
  override eq(other: FormulaWidget) {
    return (
      other.tex === this.tex && other.block === this.block && other.selected === this.selected
    )
  }
  override get estimatedHeight() {
    return this.block ? 72 : -1
  }
  toDOM(view: EditorView) {
    const el: HTMLElement = document.createElement(this.block ? 'div' : 'span')
    el.className = this.block ? 'md-formula md-formula-block' : 'md-formula'
    this.fill(el, view)
    el.addEventListener('mousedown', (event) => {
      if (event.button !== 0 || view.state.readOnly) return
      event.preventDefault()
      view.dispatch({ effects: openCard.of(view.posAtDOM(el)) })
    })
    return el
  }
  // While it is being written the same box is drawn again: the page does not blink.
  override updateDOM(dom: HTMLElement, view: EditorView) {
    if (dom.classList.contains('md-formula-block') !== this.block) return false
    dom.toggleAttribute('data-selected', this.selected)
    if (dom.dataset.tex !== this.tex) this.fill(dom, view)
    return true
  }
  override ignoreEvent() {
    return true
  }
  private fill(el: HTMLElement, view: EditorView) {
    el.dataset.tex = this.tex
    const html = drawFormula(this.tex, this.block)
    el.toggleAttribute('data-raw', html === null)
    if (html !== null) el.innerHTML = html
    else el.textContent = this.tex || 'fórmula'
    if (html === null && !formulasLoaded())
      void loadFormulas().then(() => {
        if (!formulasLoaded() || el.dataset.tex !== this.tex) return
        this.fill(el, view)
        view.requestMeasure()
      })
  }
}
