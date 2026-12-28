import { syntaxTree } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'

import { noteEnv, reading } from './env'
import { wikiParts } from './live'

/** What the link at this place leads to: a name in the folder, or an address. */
export function linkAt(state: EditorState, at: number): string | null {
  for (const side of [1, -1] as const)
    for (
      let node: SyntaxNode | null = syntaxTree(state).resolveInner(at, side);
      node;
      node = node.parent
    ) {
      if (node.name === 'WikiLink' || node.name === 'WikiEmbed')
        return wikiParts(state.sliceDoc(node.from, node.to)).target.split('#')[0]!
      const url =
        node.name === 'Link' ? node.getChild('URL') : node.name === 'URL' ? node : null
      if (url) return state.sliceDoc(url.from, url.to)
    }
  return null
}

/** ⌘click goes where a link leads; where the note is only read, any click does. */
export const follow = EditorView.domEventHandlers({
  click(event, view) {
    if (!(event.metaKey || event.ctrlKey || view.state.facet(reading))) return false
    const at = view.posAtCoords({ x: event.clientX, y: event.clientY })
    const target = at === null ? null : linkAt(view.state, at)
    if (!target) return false
    event.preventDefault()
    view.state.facet(noteEnv).follow(target)
    return true
  },
})
