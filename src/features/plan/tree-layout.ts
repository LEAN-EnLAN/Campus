import type { SubjectView, YearGroup } from '@/domain/types'

/** Pixels above and below the centre of a disc: the disc, its name, some air. */
const NODE = { above: 24, below: 63 }
/** A name that fits in one line. */
const SHORT = { above: 24, below: 51 }
const ONE_LINE = 22
/** The room a line takes when it goes past a year without stopping there. */
const PASS = { above: 5, below: 8 }

interface Slot {
  id: string
  /** A line on its way to a later year, not a subject. */
  passing: boolean
  short: boolean
  y: number
}

export interface TreeEdge {
  from: string
  to: string
  /** In a box 100 wide and `height` tall. */
  path: string
}

export interface TreeLayout {
  height: number
  /** Where the centre of each disc is: x in hundredths of the width, y in pixels. */
  at: ReadonlyMap<string, { x: number; y: number }>
  /** Subject ids of each year, from top to bottom. */
  order: readonly (readonly string[])[]
  edges: readonly TreeEdge[]
}

/**
 * The correlativas worth drawing: if Análisis II already asks for Análisis I, whoever
 * asks for both gets one line, from Análisis II. Nothing is lost, the way is still there.
 */
export function essentialEdges(
  subjects: readonly Pick<SubjectView, 'id' | 'requirements'>[],
): { from: string; to: string }[] {
  const known = new Set(subjects.map((s) => s.id))
  const needs = new Map(
    subjects.map((s) => [
      s.id,
      new Set(s.requirements.map((r) => r.curriculumSubjectId).filter((id) => known.has(id))),
    ]),
  )
  return subjects.flatMap((s) => {
    const direct = [...needs.get(s.id)!]
    return direct
      .filter((id) => !direct.some((other) => other !== id && walk(other, needs).has(id)))
      .map((id) => ({ from: id, to: s.id }))
  })
}

/** Everything reachable from `start`, without it. */
export function walk(
  start: string,
  next: ReadonlyMap<string, Iterable<string>>,
): ReadonlySet<string> {
  const seen = new Set<string>()
  const pending = [start]
  while (pending.length > 0) {
    for (const id of next.get(pending.pop()!) ?? []) {
      if (seen.has(id) || id === start) continue
      seen.add(id)
      pending.push(id)
    }
  }
  return seen
}

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length
const sizeOf = (slot: Slot) => (slot.passing ? PASS : slot.short ? SHORT : NODE)

/**
 * Where everything goes: a column per year, each ordered so the lines cross little
 * (the barycentre method), and a line that skips a year gets a place of its own in it.
 */
export function layoutTree(byYear: readonly YearGroup[]): TreeLayout {
  const subjects = byYear.flatMap((g) => g.subjects)
  const column = new Map(byYear.flatMap((g, i) => g.subjects.map((s) => [s.id, i] as const)))
  const columns: Slot[][] = byYear.map((g) =>
    g.subjects.map((s) => ({
      id: s.id,
      passing: false,
      short: s.name.length <= ONE_LINE,
      y: 0,
    })),
  )

  // A route is the list of stops of one line. Lines from one subject share their stops.
  const routes = essentialEdges(subjects).map(({ from, to }) => {
    const stops = [from]
    for (let c = column.get(from)! + 1; c < column.get(to)!; c++) {
      const id = `${from}>${c}`
      if (!columns[c]!.some((slot) => slot.id === id))
        columns[c]!.push({ id, passing: true, short: true, y: 0 })
      column.set(id, c)
      stops.push(id)
    }
    return { from, to, stops: [...stops, to] }
  })

  const beside = { before: new Map<string, string[]>(), after: new Map<string, string[]>() }
  for (const { stops } of routes)
    for (let i = 1; i < stops.length; i++) {
      const [a, b] = [stops[i - 1]!, stops[i]!]
      if (column.get(a) === column.get(b)) continue
      beside.after.set(a, [...(beside.after.get(a) ?? []), b])
      beside.before.set(b, [...(beside.before.get(b) ?? []), a])
    }

  let best = columns.map((slots) => [...slots])
  let fewest = crossings(best, beside.after)
  let current = best
  for (let turn = 0; turn < 24 && fewest > 0; turn++) {
    const forward = turn % 2 === 0
    const side = forward ? beside.before : beside.after
    const next = current.map((slots) => [...slots])
    for (const c of forward ? next.keys() : [...next.keys()].reverse()) {
      const rank = new Map(
        next.flatMap((slots) => slots.map((slot, i) => [slot.id, i / slots.length] as const)),
      )
      const pull = (slot: Slot) => {
        const near = side.get(slot.id)
        return near ? mean(near.map((id) => rank.get(id)!)) : rank.get(slot.id)!
      }
      next[c] = next[c]!.map((slot) => ({ slot, pull: pull(slot) }))
        .sort((a, b) => a.pull - b.pull)
        .map(({ slot }) => slot)
    }
    current = next
    const now = crossings(current, beside.after)
    if (now < fewest) [best, fewest] = [current, now]
  }

  const height = place(best, beside)
  const at = new Map(
    best.flatMap((slots, i) =>
      slots.map(
        (slot) =>
          [slot.id, { x: ((i + 0.5) / best.length) * 100, y: Math.round(slot.y) }] as const,
      ),
    ),
  )
  const wide = 100 / Math.max(1, best.length)

  return {
    height,
    at,
    order: best.map((slots) => slots.filter((s) => !s.passing).map((s) => s.id)),
    edges: routes.map(({ from, to, stops }) => {
      const points = stops.map((id) => at.get(id)!)
      const [first, ...rest] = points
      let path = `M${first!.x} ${first!.y}`
      let last = first!
      for (const p of rest) {
        const bend = p.x === last.x ? wide * 0.42 : wide * 0.5
        // Two of the same year: out to the side and back.
        const back = p.x === last.x ? p.x + bend : p.x - bend
        path += `C${last.x + bend} ${last.y} ${back} ${p.y} ${p.x} ${p.y}`
        last = p
      }
      return { from, to, path }
    }),
  }
}

function crossings(columns: Slot[][], after: ReadonlyMap<string, string[]>): number {
  let count = 0
  for (let c = 0; c + 1 < columns.length; c++) {
    const place = new Map(columns[c + 1]!.map((slot, i) => [slot.id, i]))
    const lines = columns[c]!.flatMap((slot, i) =>
      (after.get(slot.id) ?? []).map((id) => [i, place.get(id)!] as const),
    )
    for (let i = 0; i < lines.length; i++)
      for (let j = i + 1; j < lines.length; j++)
        if ((lines[i]![0] - lines[j]![0]) * (lines[i]![1] - lines[j]![1]) < 0) count++
  }
  return count
}

/** Heights: each as close to its neighbours as the ones above and below let it. */
function place(
  columns: Slot[][],
  beside: Record<'before' | 'after', ReadonlyMap<string, string[]>>,
): number {
  const tall = (slots: Slot[]) =>
    slots.reduce((sum, slot) => sum + sizeOf(slot).above + sizeOf(slot).below, 0)
  const height = Math.max(0, ...columns.map(tall))
  const slotOf = new Map(columns.flat().map((slot) => [slot.id, slot]))

  for (const slots of columns) {
    // Spread over the whole height, so a short year does not huddle.
    const air = (height - tall(slots)) / Math.max(1, slots.length)
    let y = air / 2
    for (const slot of slots) {
      slot.y = y + sizeOf(slot).above
      y = slot.y + sizeOf(slot).below + air
    }
  }

  for (let turn = 0; turn < 16; turn++) {
    for (const slots of turn % 2 === 0 ? columns : [...columns].reverse()) {
      const wanted = slots.map((slot) => {
        const near = [
          ...(beside.before.get(slot.id) ?? []),
          ...(beside.after.get(slot.id) ?? []),
        ]
        return near.length > 0 ? mean(near.map((id) => slotOf.get(id)!.y)) : slot.y
      })
      const gap = (i: number) => sizeOf(slots[i - 1]!).below + sizeOf(slots[i]!).above
      const down = [...wanted]
      down.forEach((y, i) => {
        down[i] = Math.max(y, i === 0 ? sizeOf(slots[0]!).above : down[i - 1]! + gap(i))
      })
      const up = [...wanted]
      for (let i = up.length - 1; i >= 0; i--)
        up[i] = Math.min(
          up[i]!,
          i === up.length - 1 ? height - sizeOf(slots[i]!).below : up[i + 1]! - gap(i + 1),
        )
      const middle = slots.map((_, i) => (down[i]! + up[i]!) / 2)
      slots.forEach((slot, i) => {
        // The average of two orders that hold, holds; the ends still need a look.
        slot.y = Math.max(i === 0 ? sizeOf(slot).above : slots[i - 1]!.y + gap(i), middle[i]!)
      })
      let floor = height
      for (let i = slots.length - 1; i >= 0; i--) {
        slots[i]!.y = Math.min(slots[i]!.y, floor - sizeOf(slots[i]!).below)
        floor = slots[i]!.y - sizeOf(slots[i]!).above
      }
    }
  }
  return height
}
