import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { FocusOrb } from './focus-orb'
import { ArtIcon, type ArtIconName } from './icon'

const timer = { label: 'Empezá', value: '25:00', onClick: vi.fn() }

describe('FocusOrb', () => {
  it('is a named button that works with a pointer and keyboard', async () => {
    const user = userEvent.setup()
    render(<FocusOrb {...timer} state="idle" progress={0} />)
    const orb = screen.getByRole('button', { name: 'Empezá: 25:00' })
    expect(orb).toHaveAttribute('type', 'button')
    await user.click(orb)
    await user.keyboard('{Enter}')
    expect(timer.onClick).toHaveBeenCalledTimes(2)
  })

  it.each(['idle', 'running', 'paused', 'break', 'done'] as const)(
    'names the time and the action in the %s state, with or without a canvas',
    (state) => {
      render(<FocusOrb {...timer} state={state} progress={Number.NaN} />)
      const orb = screen.getByRole('button', { name: 'Empezá: 25:00' })
      expect(orb).toHaveAttribute('data-state', state)
      expect(orb.querySelector('canvas')).toHaveAttribute('aria-hidden', 'true')
      expect(orb).toHaveTextContent('25:00')
    },
  )

  it('scopes icon masks to each instance', () => {
    const { container } = render(
      <>
        <FocusOrb {...timer} state="running" progress={0.4} />
        <FocusOrb {...timer} state="paused" progress={0.5} />
      </>,
    )
    const ids = Array.from(container.querySelectorAll('defs [id]'), (el) => el.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

const icons: ArtIconName[] = [
  'hoy',
  'finales',
  'carrera',
  'materias',
  'notas',
  'calendario',
  'material',
  'ajustes',
  'agente',
  'microfono',
  'buscar',
  'agregar',
  'enviar',
  'detener',
  'jugar',
  'pausa',
  'listo',
  'noche',
  'foco',
  'aprender',
]

it.each(icons)('draws distinct decorative forms for %s', (name) => {
  const { container, rerender } = render(<ArtIcon name={name} />)
  const icon = container.querySelector('svg')
  expect(icon).toHaveAttribute('aria-hidden', 'true')
  expect(icon).toHaveAttribute('viewBox', '0 0 24 24')
  const resting = icon?.querySelector('image')?.getAttribute('href')
  expect(resting).toBeTruthy()
  rerender(<ArtIcon name={name} active />)
  expect(icon).not.toBeEmptyDOMElement()
  expect(icon?.querySelector('image')?.getAttribute('href')).not.toBe(resting)
})
