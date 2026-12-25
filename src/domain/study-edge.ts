import type { BlockFeeling, StudySession } from './study-plan'

/**
 * The student's edge: how long they hold before the head leaves.
 *
 * A staircase, the way a hearing test finds a threshold: "podía seguir" pushes
 * the next block a little further, "me fui" brings it back towards the minute it
 * happened. It starts at 25, which is only a place to start, and says so until it
 * has seen enough blocks.
 *
 * It measures blocks, not people: no score, no comparison, no streak to lose.
 */

export const FIRST_BLOCK = 25
export const MIN_BLOCK = 10
export const MAX_BLOCK = 60
/** Blocks with a feeling before the number is presented as learned. */
export const LEARNED_AFTER = 3
/** Older blocks describe someone else: this many recent ones count. */
const WINDOW = 20

const clamp = (n: number) => Math.min(MAX_BLOCK, Math.max(MIN_BLOCK, n))

function step(edge: number, feeling: BlockFeeling, minutes: number): number {
  switch (feeling) {
    case 'more':
      // Never learn from a block shorter than the edge that it could be longer.
      return minutes >= edge * 0.8 ? edge * 1.12 : edge
    case 'right':
      return edge + (minutes - edge) * 0.25
    case 'lost':
      return edge + (Math.min(minutes, edge) - edge) * 0.5 - 1
  }
}

export interface StudyEdge {
  /** Minutes for the next block. */
  minutes: number
  /** Blocks it was learned from. */
  blocks: number
  learned: boolean
}

export function studyEdge(sessions: readonly StudySession[]): StudyEdge {
  const rated = sessions
    .filter((s) => s.feeling !== null && s.minutes > 0)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .slice(-WINDOW)
  const edge = rated.reduce((e, s) => clamp(step(e, s.feeling!, s.minutes)), FIRST_BLOCK)
  return {
    minutes: Math.round(edge),
    blocks: rated.length,
    learned: rated.length >= LEARNED_AFTER,
  }
}

/** A fifth of the block, and a real break after every fourth. */
export function breakAfter(blockMinutes: number, blocksToday: number): number {
  if (blocksToday > 0 && blocksToday % 4 === 0) return 20
  return Math.max(3, Math.round(blockMinutes / 5))
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

/** Minutes one unit takes in this goal. Null until it has been measured. */
export function minutesPerUnit(
  sessions: readonly StudySession[],
  goalId: string,
): number | null {
  return median(
    sessions
      .filter((s) => s.goalId === goalId && s.minutes > 0 && s.amount > 0)
      .slice(-10)
      .map((s) => s.minutes / s.amount),
  )
}

export interface NightEstimate {
  minutes: number
  blocks: number
}

/** How long tonight's amount takes. Null while there is nothing to base it on. */
export function estimateNight(
  sessions: readonly StudySession[],
  goalId: string,
  amount: number,
  edge: StudyEdge,
): NightEstimate | null {
  const each = minutesPerUnit(sessions, goalId)
  if (each === null || amount <= 0) return null
  const minutes = Math.round(each * amount)
  return { minutes, blocks: Math.max(1, Math.ceil(minutes / edge.minutes - 0.15)) }
}

/** What this student usually studies on a day they study. Null under three of them. */
export function usualNight(sessions: readonly StudySession[]): number | null {
  const byDay = new Map<string, number>()
  for (const s of sessions) byDay.set(s.day, (byDay.get(s.day) ?? 0) + s.minutes)
  return byDay.size < 3 ? null : median([...byDay.values()])
}

/** How many units fit in one block: what to aim for, not what to fail at. */
export function amountPerBlock(
  sessions: readonly StudySession[],
  goalId: string,
  left: number,
  edge: StudyEdge,
): number | null {
  const each = minutesPerUnit(sessions, goalId)
  if (each === null || left <= 0) return null
  return Math.min(left, Math.max(1, Math.round(edge.minutes / each)))
}
