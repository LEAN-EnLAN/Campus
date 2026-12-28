import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AppBoundary, ErrorScreen, NotFoundScreen } from './error-screen'
import * as loading from './load-errors'

/** A screen that breaks or does not load, with the dock around it. */

const again = vi.spyOn(loading, 'loadAgain')
beforeEach(() => {
  sessionStorage.clear()
  again.mockReset().mockResolvedValue()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.unstubAllGlobals())

const unloaded = () =>
  new TypeError('Failed to fetch dynamically imported module: http://127.0.0.1/a.js')

async function at(path: string, Screen: () => React.ReactNode) {
  const root = createRootRoute({ notFoundComponent: NotFoundScreen })
  const app = createRoute({
    getParentRoute: () => root,
    id: '_app',
    component: () => (
      <>
        <nav aria-label="Principal" />
        <Outlet />
      </>
    ),
  })
  const plan = createRoute({ getParentRoute: () => app, path: '/plan', component: Screen })
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([plan])]),
    history: createMemoryHistory({ initialEntries: [path] }),
    defaultErrorComponent: ErrorScreen,
    defaultNotFoundComponent: NotFoundScreen,
  })
  await act(async () => void render(<RouterProvider router={router as never} />))
}
const retry = () =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Reintentar' })))

describe('a screen that fails', () => {
  it('keeps the frame, speaks Spanish and works again when the mistake is over', async () => {
    let broken = true
    await at('/plan', () => {
      if (broken) throw new Error('boom')
      return <p>Carrera</p>
    })
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos abrir esta pantalla')
    expect(screen.getByRole('navigation', { name: 'Principal' })).toBeInTheDocument()
    expect(screen.queryByText(/boom|went wrong/i)).toBeNull()
    broken = false
    await retry()
    expect(await screen.findByText('Carrera')).toBeInTheDocument()
    expect(again).not.toHaveBeenCalled()
  })

  it('whose code did not load says that nobody answers, and loads again when somebody does', async () => {
    const fetch = vi.fn(async () => Promise.reject(new TypeError('refused')))
    vi.stubGlobal('fetch', fetch)
    await at('/plan', () => {
      throw unloaded()
    })
    expect(await screen.findByText('Campus no está respondiendo')).toBeInTheDocument()
    await retry()
    expect(again).not.toHaveBeenCalled()

    vi.stubGlobal('fetch', async () => new Response(''))
    await retry()
    expect(again).toHaveBeenCalledOnce()
  })

  it('after a new version loads again by itself, once', async () => {
    vi.stubGlobal('fetch', async () => new Response(''))
    const fail = () => {
      throw unloaded()
    }
    await at('/plan', fail)
    expect(again).toHaveBeenCalledOnce()
    await at('/plan', fail)
    expect(again).toHaveBeenCalledOnce()
  })
})

it('a page that is not there offers Hoy', async () => {
  await at('/nada', () => null)
  expect(screen.getByText('No encontramos esta página')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Ir a Hoy' })).toHaveAttribute('href', '/today')
})

it('what breaks outside the router is said too', () => {
  const Broken = () => {
    throw new Error('boom')
  }
  render(
    <AppBoundary>
      <Broken />
    </AppBoundary>,
  )
  expect(screen.getByRole('alert')).toHaveTextContent('No pudimos abrir esta pantalla')
})

it("the router's own reload is disarmed: with the server off it would leave the browser's error page", () => {
  loading.watchLoadErrors()
  const payload = new Error('cualquier cosa')
  window.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload }))
  expect(sessionStorage.getItem('tanstack_router_reload:cualquier cosa')).toBe('1')
  expect(loading.isLoadError(payload)).toBe(true)
  expect(loading.isLoadError(new Error('cualquier cosa'))).toBe(false)
})
