import { describe, expect, it } from 'vitest'

import {
  isCurrentSection,
  isInMore,
  MORE_GROUPS,
  MORE_ITEMS,
  NAV,
  NAV_GROUPS,
  showsFloatingAdd,
  TAB_ITEMS,
  titleForPath,
} from './nav-model'

describe('navigation model', () => {
  it('leaves no desktop destination without a way to reach it on a phone', () => {
    const reachable = new Set([...TAB_ITEMS, ...MORE_ITEMS].map((item) => item.to))
    for (const item of NAV) expect(reachable.has(item.to)).toBe(true)
  })

  it('says what the places of a group have in common, and the first one is the day', () => {
    expect(
      NAV_GROUPS.map((group) => [group.label, ...group.items.map((i) => i.label)]),
    ).toEqual([
      [null, 'Hoy', 'Calendario'],
      ['Facultad', 'Materias', 'Finales', 'Carrera'],
      ['Estudio', 'Aprender', 'Notas', 'Material'],
    ])
  })

  it('keeps what has no tab behind "Más", in the same groups', () => {
    expect(
      MORE_GROUPS.map((group) => [group.label, ...group.items.map((i) => i.label)]),
    ).toEqual([
      [null, 'Calendario'],
      ['Estudio', 'Aprender', 'Notas', 'Material'],
      [null, 'Ajustes'],
    ])
  })

  it('keeps four direct tabs plus "Más" so each tab stays above 56px at 375px', () => {
    expect(TAB_ITEMS).toHaveLength(4)
  })

  it('treats the bare root as Hoy', () => {
    expect(isCurrentSection('/', '/today')).toBe(true)
    expect(isCurrentSection('/plan', '/today')).toBe(false)
  })

  it('knows when the student is somewhere behind "Más"', () => {
    expect(isInMore('/vault')).toBe(true)
    expect(isInMore('/settings')).toBe(true)
    expect(isInMore('/plan')).toBe(false)
  })
})

describe('floating add button', () => {
  it.each(['/plan', '/courses', '/calendar'])('is shown on %s', (path) => {
    expect(showsFloatingAdd(path)).toBe(true)
  })

  it.each([
    '/today',
    '/finales',
    '/aprender',
    '/courses/algebra-12',
    '/library',
    '/vault',
    '/settings',
  ])('is hidden on %s, where the page has its own add control or would be covered', (path) => {
    expect(showsFloatingAdd(path)).toBe(false)
  })
})

describe('document titles', () => {
  it.each([
    ['/today', 'Hoy · Campus'],
    ['/', 'Hoy · Campus'],
    ['/plan', 'Carrera · Campus'],
    ['/finales', 'Finales · Campus'],
    ['/aprender', 'Aprender · Campus'],
    ['/courses', 'Materias · Campus'],
    ['/calendar', 'Calendario · Campus'],
    ['/vault', 'Notas · Campus'],
    ['/library', 'Material · Campus'],
    ['/settings', 'Ajustes · Campus'],
    ['/onboarding', 'Tu carrera · Campus'],
    ['/login', 'Entrar · Campus'],
  ])('%s is "%s"', (path, title) => {
    expect(titleForPath(path)).toBe(title)
  })

  it('names the subject on a course page', () => {
    expect(titleForPath('/courses/algebra-12', 'Álgebra')).toBe('Álgebra · Campus')
  })

  it('falls back to "Materia" while the subject is not known yet', () => {
    expect(titleForPath('/courses/algebra-12')).toBe('Materia · Campus')
  })

  it('is plain "Campus" for a path it does not know', () => {
    expect(titleForPath('/quien-sabe')).toBe('Campus')
  })
})
