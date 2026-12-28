import { afterEach, describe, expect, it } from 'vitest'

import { bringPlan, broughtPlan } from './brought-plan'

const plan = {
  title: 'Proyecto final',
  unit: 'páginas',
  total: 27,
  studyDays: 15,
  startsOn: '2026-12-25',
  dueOn: '2027-01-14',
}

describe('the plan brought from the public page', () => {
  afterEach(() => sessionStorage.clear())

  it('comes back as it was left, and goes away', () => {
    bringPlan(plan)
    expect(broughtPlan('2026-12-25')).toEqual(plan)
    bringPlan(null)
    expect(broughtPlan('2026-12-25')).toBeNull()
  })

  it('is dropped once its date went by', () => {
    bringPlan(plan)
    expect(broughtPlan('2027-01-14')).toBeNull()
  })

  it('is dropped when it is not a plan', () => {
    for (const bad of ['{', '3', '{"title":"x"}', JSON.stringify({ ...plan, total: -1 })]) {
      sessionStorage.setItem('campus.demo-plan.v1', bad)
      expect(broughtPlan('2026-12-25')).toBeNull()
    }
  })
})
