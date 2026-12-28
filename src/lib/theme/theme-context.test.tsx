import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it } from 'vitest'

import { ThemeProvider, useTheme } from './theme-context'

function Switch() {
  const { setPreference } = useTheme()
  return (
    <>
      <button onClick={() => setPreference('dark')}>Oscuro</button>
      <button onClick={() => setPreference('light')}>Claro</button>
    </>
  )
}

const bar = () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('campus.theme', 'light')
  document.head.innerHTML = `
    <meta name="theme-color" content="#123456" />
    <style>:root { --color-paper: #f4f5f7 } :root[data-theme='dark'] { --color-paper: #0b0b0d }</style>`
})
afterEach(() => {
  document.head.innerHTML = ''
  document.documentElement.removeAttribute('data-theme')
})

it("paints the browser's own bar in the colour of the page, at once", async () => {
  render(
    <ThemeProvider>
      <Switch />
    </ThemeProvider>,
  )
  expect(bar()).toBe('#f4f5f7')

  await userEvent.click(screen.getByRole('button', { name: 'Oscuro' }))
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  expect(bar()).toBe('#0b0b0d')

  await userEvent.click(screen.getByRole('button', { name: 'Claro' }))
  expect(bar()).toBe('#f4f5f7')
})
