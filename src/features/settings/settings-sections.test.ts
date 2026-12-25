import { describe, expect, it } from 'vitest'

import { parseSettingsSearch, sectionFromLegacyHash, settingsNav } from './settings-sections'

describe('parseSettingsSearch', () => {
  it('keeps a known section and drops anything else', () => {
    expect(parseSettingsSearch({ seccion: 'apariencia' })).toEqual({ seccion: 'apariencia' })
    expect(parseSettingsSearch({ seccion: 'Apariencia' })).toEqual({})
    expect(parseSettingsSearch({ seccion: 3 })).toEqual({})
    expect(parseSettingsSearch({ otra: 'cosa' })).toEqual({})
  })

  it.each(['espacio', 'privacidad', 'datos'])('opens Cuenta for the old "%s"', (old) => {
    expect(parseSettingsSearch({ seccion: old })).toEqual({ seccion: 'cuenta' })
  })
})

describe('sectionFromLegacyHash', () => {
  it('maps the old one-page anchors to their sections', () => {
    expect(sectionFromLegacyHash('asistente')).toBe('asistente')
    expect(sectionFromLegacyHash('#settings-export')).toBe('cuenta')
    expect(sectionFromLegacyHash('settings-delete-account')).toBe('cuenta')
    expect(sectionFromLegacyHash('')).toBeNull()
    expect(sectionFromLegacyHash('nada')).toBeNull()
  })
})

describe('settingsNav', () => {
  it('calls the last section by what it holds: an account, or only a folder', () => {
    expect(settingsNav({ hasAccount: true }).at(-1)?.label).toBe('Cuenta')
    expect(settingsNav({ hasAccount: false }).at(-1)?.label).toBe('Tus datos')
  })
})
