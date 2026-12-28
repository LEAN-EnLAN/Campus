import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { askToConfirm } from '@/components/ui/confirm'

import type { EditorHandle } from './note-editor'
import { useEditorGuard } from './editor-guard'

vi.mock('@/components/ui/confirm', () => ({ askToConfirm: vi.fn() }))
const confirm = vi.mocked(askToConfirm)

/**
 * Nothing the student typed is thrown away without them being asked (DEV-02).
 * The guard sits between "close / switch / leave" and the editors that hold
 * the text.
 */

function handle(path: string, unsavedAfterFlush = false, storage = true) {
  let unsaved = true
  let kept = false
  const h: EditorHandle & { flushed: number } = {
    path,
    flushed: 0,
    keep: () => {
      kept = storage
    },
    kept: () => kept,
    flush: async () => {
      h.flushed += 1
      unsaved = unsavedAfterFlush
    },
    unsaved: () => unsaved,
    hold: async () => {},
    release: (path) => {
      h.path = path
    },
    check: () => {},
  }
  return h
}

afterEach(() => vi.resetAllMocks())

describe('settle', () => {
  it('flushes the matching editors and lets the caller proceed when everything saved', async () => {
    const { result } = renderHook(() => useEditorGuard())
    const a = handle('a.md')
    const b = handle('b.md')
    result.current.register(a)
    result.current.register(b)

    expect(await result.current.settle((p) => p === 'a.md')).toBe(true)
    expect(a.flushed).toBe(1)
    expect(b.flushed).toBe(0)
    expect(confirm).not.toHaveBeenCalled()
  })

  it('asks before discarding text that could not be saved, and obeys the answer', async () => {
    const { result } = renderHook(() => useEditorGuard())
    result.current.register(handle('a.md', true, false))

    confirm.mockResolvedValueOnce(false)
    expect(await result.current.settle()).toBe(false)
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ body: 'Esta nota tiene cambios que no se pudieron guardar.' }),
    )

    confirm.mockResolvedValueOnce(true)
    expect(await result.current.settle()).toBe(true)
  })

  it('names how many notes when several are affected', async () => {
    confirm.mockResolvedValue(false)
    const { result } = renderHook(() => useEditorGuard())
    result.current.register(handle('a.md', true, false))
    result.current.register(handle('b.md', true, false))
    await result.current.settle()
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ body: 'Hay 2 notas con cambios que no se pudieron guardar.' }),
    )
  })

  it('does not speak of losing what this browser kept', async () => {
    confirm.mockResolvedValue(true)
    const { result } = renderHook(() => useEditorGuard())
    const a = handle('a.md', true)
    result.current.register(a)
    await result.current.settle()
    expect(a.kept()).toBe(true)
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: '¿Salir sin guardar?' }),
    )
  })

  it('an unregistered editor is no longer asked', async () => {
    const { result } = renderHook(() => useEditorGuard())
    const a = handle('a.md', true)
    const off = result.current.register(a)
    off()
    expect(await result.current.settle()).toBe(true)
    expect(a.flushed).toBe(0)
  })
})

describe('files that get another name', () => {
  it('their editors wait, the others go on, and each is told where it is', async () => {
    const { result } = renderHook(() => useEditorGuard())
    const [a, b] = [handle('Mat/a.md'), handle('b.md')]
    const held = [a, b].map((h) => vi.spyOn(h, 'hold'))
    result.current.register(a)
    result.current.register(b)
    const release = await result.current.hold((p) => p.startsWith('Mat/'))
    expect(held.map((spy) => spy.mock.calls.length)).toEqual([1, 0])
    release((p) => p.replace('Mat/', 'Análisis/'))
    expect([a.path, b.path]).toEqual(['Análisis/a.md', 'b.md'])
  })
})

describe('closing the browser tab', () => {
  const fire = (type: 'beforeunload' | 'pagehide') => {
    const event = new Event(type, { cancelable: true })
    window.dispatchEvent(event)
    return event
  }

  it('warns and starts saving while an editor holds unsaved text', () => {
    const { result } = renderHook(() => useEditorGuard())
    const a = handle('a.md')
    result.current.register(a)

    const event = fire('beforeunload')
    expect(event.defaultPrevented).toBe(true)
    expect(a.flushed).toBe(1)
  })

  it('stays silent when everything is saved', () => {
    const { result } = renderHook(() => useEditorGuard())
    const a = handle('a.md')
    a.unsaved = () => false
    result.current.register(a)
    expect(fire('beforeunload').defaultPrevented).toBe(false)
  })

  it('pagehide also tries to flush, without prompting', () => {
    const { result } = renderHook(() => useEditorGuard())
    const a = handle('a.md')
    result.current.register(a)
    fire('pagehide')
    expect(a.flushed).toBe(1)
  })

  it('removes its listeners on unmount', () => {
    const { result, unmount } = renderHook(() => useEditorGuard())
    const a = handle('a.md')
    result.current.register(a)
    unmount()
    expect(fire('beforeunload').defaultPrevented).toBe(false)
  })
})
