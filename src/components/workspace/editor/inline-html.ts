import { drawFormula, formulasLoaded, loadFormulas } from '@/lib/formula'

/** The few marks a cell of a table may have, as elements. Never as HTML. */
const PIECE =
  /\*\*(?<strong>[^*]+)\*\*|\*(?<em>[^*]+)\*|==(?<mark>[^=]+)==|~~(?<s>[^~]+)~~|`(?<code>[^`]+)`|\$(?<math>[^$\s](?:[^$]*[^$\s])?)\$|\[\[(?:[^\]|]*\|)?(?<link>[^\]]+)\]\]|<br ?\/?>/g

export function writeInline(el: HTMLElement, text: string, onLater: () => void) {
  el.replaceChildren()
  let from = 0
  for (const found of text.matchAll(PIECE)) {
    el.append(text.slice(from, found.index))
    from = found.index + found[0].length
    const [kind, words] = Object.entries(found.groups!).find(([, value]) => value) ?? []
    if (!kind || !words) {
      el.append(document.createElement('br'))
      continue
    }
    const piece = document.createElement(kind === 'math' || kind === 'link' ? 'span' : kind)
    piece.textContent = words
    if (kind === 'link') piece.className = 'md-link'
    if (kind === 'code') piece.className = 'md-inline-code'
    if (kind === 'mark') piece.className = 'md-highlight'
    if (kind === 'math') {
      const html = drawFormula(words, false)
      if (html !== null) piece.innerHTML = html
      else if (!formulasLoaded()) void loadFormulas().then(() => formulasLoaded() && onLater())
    }
    el.append(piece)
  }
  el.append(text.slice(from))
}
