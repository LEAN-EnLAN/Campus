import { StateEffect } from '@codemirror/state'

/** Open what the link or the formula at this place says, to be changed. */
export const openCard = StateEffect.define<number>({ map: (at, changes) => changes.mapPos(at) })
export const closeCard = StateEffect.define<null>()
