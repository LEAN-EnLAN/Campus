import { readFileSync } from 'node:fs'

import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { NAV, NAV_DOCK, NAV_GROUPS } from './nav-model'
import { useNativeRail } from './native-rail'

const navigate = vi.hoisted(() => vi.fn())
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }))

const hear = (detail: unknown) =>
  act(() => void window.dispatchEvent(new CustomEvent('campus:native', { detail })))

it('what is chosen in the menu bar is what the page does', () => {
  const actions = { buscar: vi.fn(), agregar: vi.fn(), barra: vi.fn() }
  const { unmount } = renderHook(() =>
    useNativeRail({ pathname: '/today', shown: true, actions }),
  )
  hear('/plan')
  expect(navigate).toHaveBeenCalledWith({ to: '/plan' })
  hear('buscar')
  expect(actions.buscar).toHaveBeenCalledOnce()
  // Nothing it does not know, and nothing once the shell is gone.
  hear('cualquiera')
  hear({ id: 'barra' })
  unmount()
  hear('barra')
  expect(actions.barra).not.toHaveBeenCalled()
})

it('the menu bar of the Mac has the sections of the app, in the same order', () => {
  const rust = readFileSync('desktop/src-tauri/src/mac/menu.rs', 'utf8')
  const sections = [...rust.matchAll(/^ {4}\("(\/\w+)", "(\w+)"\),$/gm)].map((m) => [
    m[1],
    m[2],
  ])
  expect(sections).toEqual(NAV.map((item) => [item.to, item.label]))
  const lines = /STARTS: [^=]+= \[(.*)\]/.exec(rust)?.[1]?.match(/\/\w+/g)
  const starts = [...NAV_GROUPS.slice(1), { items: NAV_DOCK }].map(({ items }) => items[0]?.to)
  expect(lines).toEqual(starts)
})

it('the bar of the Mac knows every icon it can be sent', () => {
  const rust = readFileSync('desktop/src-tauri/src/mac/rail.rs', 'utf8')
  for (const { icon } of NAV) expect(rust).toContain(`"${icon}" => "`)
})
