import { commonmarkLanguage, markdown } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import { tags } from '@lezer/highlight'
import { GFM, type DelimiterType, type MarkdownConfig } from '@lezer/markdown'

/**
 * The Markdown of a note: GitHub's, plus what Obsidian writes. Everything the editor
 * draws is a node of this tree, so drawing never guesses with its own regular expression.
 *
 * Two things of the standard are left out because nobody means them in a note: a line of
 * dashes under a paragraph (it would turn the paragraph into a title) and four spaces of
 * indent (it would turn it into code).
 */
const HIGHLIGHT: DelimiterType = { resolve: 'Highlight', mark: 'HighlightMark' }
const [EQUALS, DOLLAR, BRACKET, BANG, HASH] = [61, 36, 91, 33, 35]

const WIKI = /^\[\[[^[\]\n]+\]\]/
/** `$5 y $6` is money: a formula has no space inside its signs, nor a digit after them. */
const MATH = /^\$(?![\s$])(?:[^$\n\\]|\\.)*?(?<!\s)\$(?!\d)/
const DISPLAY_MATH = /^\$\$(?!\$)[^\n]+?\$\$/
const TAG = /^#[\p{L}_][\p{L}\p{N}_/-]*/u

const notes: MarkdownConfig = {
  remove: ['SetextHeading', 'IndentedCode'],
  defineNodes: [
    { name: 'WikiLink', style: tags.link },
    { name: 'WikiEmbed', style: tags.link },
    { name: 'Highlight', style: { 'Highlight/...': tags.special(tags.content) } },
    { name: 'HighlightMark', style: tags.processingInstruction },
    { name: 'InlineMath', style: tags.monospace },
    { name: 'DisplayMath', style: tags.monospace },
    { name: 'MathBlock', block: true, style: tags.monospace },
    { name: 'Tag', style: tags.labelName },
  ],
  parseBlock: [
    {
      // Its own lines, whatever is in them: `- b` in a formula is not a list.
      name: 'MathBlock',
      before: 'FencedCode',
      parse(cx, line) {
        const text = line.text.slice(line.pos)
        if (!text.startsWith('$$')) return false
        const rest = text.slice(2).trimEnd()
        // Closed in its line with something after it: a formula among words.
        if (/\$\$/.test(rest) && !/^[^$]+\$\$$/.test(rest)) return false
        const from = cx.lineStart + line.pos
        let to = cx.lineStart + line.text.length
        if (!rest.endsWith('$$'))
          while (cx.nextLine()) {
            to = cx.lineStart + line.text.length
            if (line.text.trimEnd().endsWith('$$')) break
          }
        cx.nextLine()
        cx.addElement(cx.elt('MathBlock', from, to))
        return true
      },
      endLeaf: (_, line) => line.text.startsWith('$$', line.pos),
    },
  ],
  parseInline: [
    {
      name: 'WikiLink',
      before: 'Link',
      parse(cx, next, pos) {
        const embed = next === BANG
        const from = embed ? pos + 1 : pos
        if ((next !== BRACKET && !embed) || cx.char(from) !== BRACKET) return -1
        const found = WIKI.exec(cx.slice(from, cx.end))
        if (!found) return -1
        const name = embed ? 'WikiEmbed' : 'WikiLink'
        return cx.addElement(cx.elt(name, pos, from + found[0].length))
      },
    },
    {
      name: 'Highlight',
      after: 'Emphasis',
      parse(cx, next, pos) {
        if (next !== EQUALS || cx.char(pos + 1) !== EQUALS || cx.char(pos + 2) === EQUALS)
          return -1
        const space = /^\s?$/
        const opens = !space.test(cx.slice(pos + 2, pos + 3))
        const closes = !space.test(cx.slice(pos - 1, pos))
        return cx.addDelimiter(HIGHLIGHT, pos, pos + 2, opens, closes)
      },
    },
    {
      name: 'Math',
      before: 'Emphasis',
      parse(cx, next, pos) {
        if (next !== DOLLAR) return -1
        const text = cx.slice(pos, cx.end)
        const display = DISPLAY_MATH.exec(text)
        const found = display ?? MATH.exec(text)
        if (!found) return -1
        const name = display ? 'DisplayMath' : 'InlineMath'
        return cx.addElement(cx.elt(name, pos, pos + found[0].length))
      },
    },
    {
      name: 'Tag',
      parse(cx, next, pos) {
        if (next !== HASH || !/^[\s(]?$/.test(cx.slice(pos - 1, pos))) return -1
        const found = TAG.exec(cx.slice(pos, cx.end))
        return found ? cx.addElement(cx.elt('Tag', pos, pos + found[0].length)) : -1
      },
    },
  ],
}

export const noteLanguage = markdown({
  base: commonmarkLanguage,
  extensions: [GFM, notes],
  codeLanguages: languages,
  completeHTMLTags: false,
  // Its keys are given their place among the note's own (note-extensions.ts).
  addKeymap: false,
})
