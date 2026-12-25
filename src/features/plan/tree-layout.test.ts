import { describe, expect, it } from 'vitest'

import { computeSubjectViews, groupByYear } from '@/domain/availability'
import { edge, subject } from '@/domain/test-fixtures'
import type { PrerequisiteEdge } from '@/domain/types'

import { essentialEdges, layoutTree } from './tree-layout'

const plan = (years: Record<string, number>, needs: [string, string][]) =>
  computeSubjectViews({
    subjects: Object.entries(years).map(([id, yearLevel], displayOrder) => ({
      ...subject(id),
      yearLevel,
      displayOrder,
    })),
    prerequisites: needs.map(([from, on]): PrerequisiteEdge => edge(from, on, 'to_take')),
    states: [],
    prerequisitesKnown: true,
  })

describe('essentialEdges', () => {
  it('leaves out what another correlativa already asks for', () => {
    const views = plan({ a: 1, b: 2, c: 3 }, [
      ['b', 'a'],
      ['c', 'b'],
      ['c', 'a'],
    ])
    expect(essentialEdges(views)).toEqual([
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
    ])
  })
})

describe('layoutTree', () => {
  const years: Record<string, number> = {}
  const needs: [string, string][] = []
  for (let y = 1; y <= 5; y++)
    for (let i = 0; i < 4 + (y % 3); i++) {
      years[`${y}${i}`] = y
      if (y > 1) needs.push([`${y}${i}`, `${y - 1}${(i * 2) % 4}`])
      // A few skip a year, and one asks for a classmate of the same year.
      if (y > 2 && i === 1) needs.push([`${y}${i}`, `${y - 2}3`])
    }
  needs.push(['31', '30'])
  const tree = layoutTree(groupByYear(plan(years, needs)))

  it('gives every subject a place of its own, inside the picture', () => {
    expect(tree.order.flat().sort()).toEqual(Object.keys(years).sort())
    for (const ids of tree.order) {
      const heights = ids.map((id) => tree.at.get(id)!.y)
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(24)
      expect(Math.max(...heights)).toBeLessThanOrEqual(tree.height - 51)
      heights.slice(1).forEach((y, i) => expect(y - heights[i]!).toBeGreaterThanOrEqual(74))
    }
  })

  it('draws each line from one disc to the other', () => {
    for (const { from, to, path } of tree.edges) {
      const [a, b] = [tree.at.get(from)!, tree.at.get(to)!]
      expect(path.startsWith(`M${a.x} ${a.y}C`)).toBe(true)
      expect(path.endsWith(` ${b.x} ${b.y}`)).toBe(true)
    }
  })

  it('is empty for a plan with nothing in it', () => {
    expect(layoutTree([])).toMatchObject({ height: 0, edges: [] })
  })
})
