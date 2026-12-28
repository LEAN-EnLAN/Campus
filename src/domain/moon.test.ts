import { describe, expect, it } from 'vitest'

import { moonPhase } from './moon'

describe('the moon', () => {
  it('is new and full when it was', () => {
    // The total solar eclipse of 8 April 2024 and the lunar one of 14 March 2025.
    const eclipse = moonPhase(new Date(Date.UTC(2024, 3, 8, 18, 21)))
    expect(Math.min(eclipse, 1 - eclipse)).toBeLessThan(0.03)
    expect(Math.abs(moonPhase(new Date(Date.UTC(2025, 2, 14, 6, 55))) - 0.5)).toBeLessThan(0.03)
  })
})
