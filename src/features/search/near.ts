import { normalize } from '@/domain/search'

/** Slips a word of this length is allowed: "analsis" one, "matmaticas" two. */
const allowed = (word: string) => (word.length < 4 ? 0 : word.length < 8 ? 1 : 2)

/** Letters added, lost, changed or swapped between two words. */
export function slips(a: string, b: string): number {
  let before: number[] = []
  let row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1]
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (same ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        next[j] = Math.min(next[j]!, before[j - 2]! + 1)
    }
    before = row
    row = next
  }
  return row[b.length]!
}

/** How far a word is from a name's word, whole or as far as it has been typed. */
function distance(word: string, name: string): number {
  const starts = [-1, 0, 1].map((more) => name.slice(0, word.length + more))
  return Math.min(...[name, ...starts].map((part) => slips(word, part)))
}

/**
 * The few names that are one slip away from what was typed, nearest first. Every word
 * has to be near some word of the name: a guess that only half fits is noise.
 */
export function nearest<T>(
  typed: string,
  from: readonly T[],
  nameOf: (one: T) => string,
  most = 4,
): T[] {
  const words = normalize(typed).split(' ').filter(Boolean)
  if (words.length === 0) return []
  return from
    .flatMap((one) => {
      const name = normalize(nameOf(one)).split(' ')
      let far = 0
      for (const word of words) {
        const best = Math.min(...name.map((part) => distance(word, part)))
        if (best > allowed(word)) return []
        far += best
      }
      return [{ one, far }]
    })
    .sort((a, b) => a.far - b.far)
    .slice(0, most)
    .map(({ one }) => one)
}
