import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Illustration } from './illustration'
import { ILLUSTRATIONS } from './illustrations'

describe('Illustration', () => {
  it('announces the registry description', () => {
    render(<Illustration name="today-empty" />)
    expect(screen.getByRole('img', { name: ILLUSTRATIONS['today-empty'].alt })).toBeVisible()
  })

  it('is invisible to assistive tech when decorative', () => {
    render(<Illustration name="today-empty" decorative />)
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('lets the surface override the description', () => {
    render(<Illustration name="workspace-local" alt="Tu carpeta" />)
    expect(screen.getByRole('img', { name: 'Tu carpeta' })).toBeVisible()
  })
})
