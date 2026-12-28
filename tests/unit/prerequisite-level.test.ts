import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * A database seeded before `requires` existed gets its levels from two migrations: a
 * backfill guessed from `kind`, then the rows whose plan says otherwise. The result has
 * to be what `seed.sql` gives a new database, or the same subject opens on one and not
 * on the other.
 */
const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')

const seeded = [
  ...read('supabase/seed.sql').matchAll(
    /\('([0-9a-f-]{36})', '[0-9a-f-]{36}', '[0-9a-f-]{36}', '(to_take|to_pass)'::public\.prerequisite_kind, '(regularized|passed)'\)/g,
  ),
].map(([, id, kind, requires]) => ({ id: id!, kind: kind!, requires: requires! }))

const corrected = new Map(
  [
    ...read('supabase/migrations/20261228000100_prerequisite_level_reference.sql').matchAll(
      /set requires = '(\w+)'\s+where id in \(([^)]*)\)/g,
    ),
  ].flatMap(([, level, ids]) =>
    [...ids!.matchAll(/'([0-9a-f-]{36})'/g)].map(([, id]) => [id!, level!] as const),
  ),
)

describe('levels of the correlativas on a database that was already seeded', () => {
  it('reads every row of the seed', () => {
    const prerequisites = read('supabase/seed.sql').match(/::public\.prerequisite_kind/g)
    expect(seeded.length).toBeGreaterThan(0)
    expect(seeded).toHaveLength(prerequisites!.length)
  })

  it('ends with the level the seed gives a new one', () => {
    const wrong = seeded.filter(({ id, kind, requires }) => {
      const backfilled = kind === 'to_pass' ? 'passed' : 'regularized'
      return (corrected.get(id) ?? backfilled) !== requires
    })
    expect(wrong).toEqual([])
  })

  it('names only rows the seed has', () => {
    const known = new Set(seeded.map(({ id }) => id))
    expect([...corrected.keys()].filter((id) => !known.has(id))).toEqual([])
  })
})
