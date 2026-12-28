import { describe, expect, it } from 'vitest'

import { bendAt, liquidMap } from './liquid'

describe('the bend of the rim', () => {
  it('is most at the edge, and nothing where the glass is flat', () => {
    expect(bendAt(1)).toBe(0)
    const depths = [0, 0.2, 0.4, 0.6, 0.8, 1].map(bendAt)
    expect(depths).toEqual([...depths].sort((a, b) => b - a))
    expect(depths[0]).toBeGreaterThan(0.6)
    expect(depths[0]).toBeLessThanOrEqual(1)
  })
})

describe('the map', () => {
  const [width, height] = [60, 20]
  const map = liquidMap(width, height, 10, 6)
  const at = (x: number, y: number) => [
    ...map.slice((y * width + x) * 4, (y * width + x) * 4 + 3),
  ]

  it('leaves the middle alone', () => {
    expect(at(30, 10)).toEqual([128, 128, 0])
  })
  it('looks inwards from each side, the same amount', () => {
    const [left, right] = [at(0, 10)[0]!, at(59, 10)[0]!]
    expect(left).toBeGreaterThan(170)
    expect(right).toBeLessThan(85)
    expect(left + right).toBeCloseTo(255, -1)
    expect(at(30, 0)[1]).toBeGreaterThan(170)
    expect(at(30, 0)[0]).toBe(128)
  })
})
