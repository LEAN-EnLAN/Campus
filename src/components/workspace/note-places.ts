import { historyField } from '@codemirror/commands'
import { EditorState, type EditorStateConfig } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'

import { movedPath } from '@/lib/workspace/model'

/**
 * Where one was in each note, and what could be undone in it: going to another tab and
 * coming back is not starting again. Lasts as long as the window.
 */
interface Place {
  text: string
  state: unknown
  scroll: number
}
const MOST = 40
const places = new Map<string, Place>()

export function rememberPlace(key: string, view: EditorView, scroll: number) {
  places.delete(key)
  places.set(key, {
    text: view.state.doc.toString(),
    state: view.state.toJSON({ history: historyField }),
    scroll,
  })
  for (const oldest of places.keys()) {
    if (places.size <= MOST) break
    places.delete(oldest)
  }
}

/** The same note as it was left, if it still says the same. */
export function placeOf(key: string, text: string, config: EditorStateConfig) {
  const place = places.get(key)
  if (place?.text !== text) return null
  try {
    const state = EditorState.fromJSON(place.state, config, { history: historyField })
    return { state, scroll: place.scroll }
  } catch {
    return null
  }
}

export function movePlaces(prefix: string, from: string, to: string) {
  for (const [key, place] of [...places]) {
    if (!key.startsWith(prefix)) continue
    const path = key.slice(prefix.length)
    const moved = movedPath(path, from, to)
    if (moved === path) continue
    places.delete(key)
    places.set(prefix + moved, place)
  }
}
