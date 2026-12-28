import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { moveDrafts, moveVaultDrafts, NoteDrafts } from './drafts'

/** Text that could not be saved, waiting in this browser. */

let store: Map<string, string>
beforeEach(() => {
  store = new Map()
  vi.stubGlobal('localStorage', {
    get length() {
      return store.size
    },
    key: (i: number) => [...store.keys()][i] ?? null,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  })
})
afterEach(() => vi.unstubAllGlobals())

const left = (vault: string, path: string) => new NoteDrafts(vault, path).latest()?.text ?? null

describe('drafts', () => {
  it('are found by whoever opens that note next, and by nobody else', () => {
    new NoteDrafts('/v', 'a.md').keep('mío', 1)
    expect(left('/v', 'a.md')).toBe('mío')
    expect(left('/v', 'a.md.md')).toBeNull()
    expect(left('/otra', 'a.md')).toBeNull()
  })

  it('of two windows do not erase each other', () => {
    const one = new NoteDrafts('/v', 'a.md')
    const two = new NoteDrafts('/v', 'a.md')
    one.keep('uno', 1)
    two.keep('dos', 1)
    two.drop()
    expect(left('/v', 'a.md')).toBe('uno')
  })

  it('taken by an editor go away with its next save', () => {
    new NoteDrafts('/v', 'a.md').keep('mío', 1)
    const next = new NoteDrafts('/v', 'a.md')
    next.take(next.latest()!)
    expect(next.kept).toBe(true)
    next.drop()
    expect(store.size).toBe(0)
  })

  it('follow a renamed note, a renamed folder and a moved vault', () => {
    new NoteDrafts('/v', 'Mat/a.md').keep('mío', 1)
    moveDrafts('/v', 'Mat/a.md', 'Mat/b.md')
    expect(left('/v', 'Mat/b.md')).toBe('mío')
    moveDrafts('/v', 'Mat', 'Análisis')
    expect(left('/v', 'Análisis/b.md')).toBe('mío')
    moveVaultDrafts('/v', '/w')
    expect(left('/w', 'Análisis/b.md')).toBe('mío')
    expect(store.size).toBe(1)
  })

  it('say when they did not fit, and are nothing without a folder', () => {
    const full = new NoteDrafts('/v', 'a.md')
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    full.keep('mío', 1)
    expect(full.kept).toBe(false)
    const demo = new NoteDrafts(null, 'a.md')
    demo.keep('mío', 1)
    expect([demo.kept, demo.latest()]).toEqual([false, null])
  })
})

it('taking an older one does not lose what this editor had kept', () => {
  const before = new NoteDrafts('/v', 'n.md')
  before.keep('viejo', 1)
  const old = before.latest()!
  const editor = new NoteDrafts('/v', 'n.md')
  editor.keep('nuevo', 1)

  editor.take(old)
  editor.drop()
  expect(new NoteDrafts('/v', 'n.md').latest()?.text).toBe('nuevo')
})
