import { describe, expect, it } from 'vitest'

import { anchoredPlace } from './anchored'

const VIEW = { width: 1200, height: 800 }
const CARD = { width: 300, height: 240 }
const at = (left: number, top: number, width = 100, height = 24) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
})

describe('anchoredPlace', () => {
  it('goes to the right of what opened it, and to the left when there is no room', () => {
    expect(anchoredPlace(at(200, 300), CARD, VIEW).left).toBe(310)
    expect(anchoredPlace(at(1000, 300), CARD, VIEW).left).toBe(690)
  })

  it('goes under a wide one, and over it at the foot of the window', () => {
    expect(anchoredPlace(at(100, 100, 1000), CARD, VIEW)).toMatchObject({ left: 450, top: 134 })
    expect(anchoredPlace(at(100, 700, 1000), CARD, VIEW).top).toBe(450)
  })

  it('is always whole inside the window', () => {
    for (const x of [0, 400, 1100])
      for (const y of [0, 400, 776]) {
        const { left, top } = anchoredPlace(at(x, y), CARD, VIEW)
        expect(left).toBeGreaterThanOrEqual(12)
        expect(top).toBeGreaterThanOrEqual(12)
        expect(left + CARD.width).toBeLessThanOrEqual(1188)
        expect(top + CARD.height).toBeLessThanOrEqual(788)
      }
  })

  it('grows from the middle of its anchor', () => {
    expect(anchoredPlace(at(200, 300), CARD, VIEW).origin).toBe('-60px 56px')
  })
})
