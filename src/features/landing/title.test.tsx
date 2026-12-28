import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { LandingPage } from './landing-page'
import { Title } from './title'

const motion = (reduce: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('reduce'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))

/** Where the title is when the page opens. Returns what makes it come into view. */
function at(top: number) {
  let see: (entries: { isIntersecting: boolean }[]) => void = () => {}
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: typeof see) {
        see = callback
      }
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect)
  return () => act(() => see([{ isIntersecting: true }]))
}

const title = () => {
  render(<Title id="t">Gratis en todos lados</Title>)
  return screen.getByRole('heading', { name: 'Gratis en todos lados' })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  history.replaceState(null, '', '/')
})

describe('Title', () => {
  it('waits below the window and rises when it comes into view', () => {
    motion(false)
    const see = at(innerHeight + 200)
    const heading = title()
    expect(heading).toHaveAttribute('data-rise', 'waiting')
    see()
    expect(heading).toHaveAttribute('data-rise', 'rising')
  })

  it('is never hidden when it is already on screen', () => {
    motion(false)
    at(100)
    expect(title()).not.toHaveAttribute('data-rise')
  })

  it('is never hidden from someone who asked for less motion', () => {
    motion(true)
    at(innerHeight + 200)
    expect(title()).not.toHaveAttribute('data-rise')
  })
})

describe('a link to a section', () => {
  it('opens the page there', () => {
    motion(true)
    history.replaceState(null, '', '/#notas')
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView')
    render(<LandingPage />)
    expect(scroll.mock.contexts[0]).toBe(document.getElementById('notas'))
  })
})
