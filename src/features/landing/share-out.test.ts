import { describe, expect, it } from 'vitest'

import { dealSheets, sheetsFor, shareOf } from './share-out'

const piles = (dealt: { owner: number }[]) =>
  dealt.reduce<Record<number, number>>((all, { owner }) => {
    all[owner] = (all[owner] ?? 0) + 1
    return all
  }, {})

describe('dealSheets', () => {
  it('gives the visitor the same as the number says, whoever is left', () => {
    for (const total of [1, 3, 7, 40, 80])
      for (const working of [[0], [0, 3], [0, 1, 2], [0, 2, 3, 4], [0, 1, 2, 3, 4]]) {
        const dealt = dealSheets(sheetsFor(total), 5, working)
        expect(dealt).toHaveLength(total)
        expect(piles(dealt)[0]).toBe(shareOf(total, working.length))
      }
  })

  it('only moves the sheets of whoever leaves', () => {
    const all = dealSheets(80, 5, [0, 1, 2, 3, 4])
    const without = dealSheets(80, 5, [0, 1, 2, 3])
    all.forEach((sheet, i) => {
      if (sheet.owner !== 4) expect(without[i]).toEqual(sheet)
    })
  })

  it('leaves no gap and no two sheets in the same place', () => {
    const dealt = dealSheets(80, 5, [0, 2])
    expect(new Set(dealt.map((s) => `${s.owner} ${s.height}`)).size).toBe(80)
    expect(Math.max(...dealt.map((s) => s.height))).toBe(39)
  })

  it('does not draw more sheets than can be seen', () => {
    expect(sheetsFor(1200)).toBe(80)
  })
})
