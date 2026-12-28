/** More sheets than these are too thin to see: from there on, each is several pages. */
const MOST_SHEETS = 80

export const sheetsFor = (total: number) => Math.min(total, MOST_SHEETS)

/** How much each of those who work takes. The first one gets what is left over. */
export const shareOf = (total: number, working: number) => Math.ceil(total / working)

/**
 * Whose pile each sheet is in, and at what height. Everyone starts with theirs, and only
 * what someone leaves changes hands, always to the lowest pile: those are the ones seen
 * flying. `working` are positions in the group, the visitor's first.
 */
export function dealSheets(
  sheets: number,
  members: number,
  working: readonly number[],
): { owner: number; height: number }[] {
  const height = new Map(working.map((member) => [member, 0]))
  const put = (owner: number) => {
    const at = height.get(owner)!
    height.set(owner, at + 1)
    return { owner, height: at }
  }
  const own = Array.from({ length: sheets }, (_, i) =>
    height.has(i % members) ? put(i % members) : null,
  )
  return own.map(
    (sheet) =>
      sheet ?? put(working.reduce((low, m) => (height.get(m)! < height.get(low)! ? m : low))),
  )
}
