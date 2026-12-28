/** Who is going to draw: a small model does better with fewer pieces to choose from. */
export type Draws = 'all' | 'lesson' | 'few'

/** The part of a prompt that teaches the pieces. Without it, the answer is words. */
export async function howToDraw(what: Draws): Promise<string> {
  try {
    const { FEW, piecesGuide, TO_SHOW } = await import('./guide')
    const only = { all: undefined, lesson: TO_SHOW, few: FEW }[what]
    return `\n\n${piecesGuide(only)}`
  } catch {
    return ''
  }
}
