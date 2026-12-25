import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AcademicShell } from '@/components/academic-shell'

import { renderRoute } from '../../../tests/unit/helpers/render-route'
import { AssistantPanel } from './assistant-panel'
import { AssistantSettingsSection } from './assistant-settings'
import type * as ContextModule from './context'
import { ASSISTANT_STORAGE_KEY, saveAssistantSettings } from './storage'

vi.mock('./context', async (importOriginal) => ({
  ...(await importOriginal<typeof ContextModule>()),
  useAssistantData: () => ({ data: null, isLoading: false }),
}))

const KEY = 'sk-ant-api03-ui-test-9876'

beforeEach(() => window.localStorage.clear())
afterEach(() => vi.unstubAllGlobals())

describe('Ajustes → Asistente', () => {
  it('keeps where the key lives and what is sent one closed line away', () => {
    render(<AssistantSettingsSection />)
    const small = screen.getByText('Qué se envía').closest('details')!
    expect(small.open).toBe(false)
    expect(small).toHaveTextContent('directo a Anthropic')
    expect(small).toHaveTextContent('La clave queda solo en este dispositivo')
    expect(screen.getByRole('combobox', { name: 'Modelo' })).toHaveValue('claude-sonnet-5-5')
  })

  it('asks for a key before saving', async () => {
    const user = userEvent.setup()
    render(<AssistantSettingsSection />)
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Pegá tu clave de Anthropic.')
  })

  it('saves the key on this device, shows only its last digits, and deletes it', async () => {
    const user = userEvent.setup()
    render(<AssistantSettingsSection />)
    await user.type(screen.getByLabelText('Clave de Anthropic'), KEY)
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Modelo' }),
      'claude-haiku-5-5',
    )
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_STORAGE_KEY)!)).toEqual({
      apiKey: KEY,
      model: 'claude-haiku-5-5',
    })
    expect(screen.getByPlaceholderText(/9876$/)).toHaveValue('')
    expect(document.body.textContent).not.toContain(KEY)

    await user.click(screen.getByRole('button', { name: 'Borrar clave' }))
    expect(window.localStorage.getItem(ASSISTANT_STORAGE_KEY)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Borrar clave' })).toBeNull()
  })

  it('"Probar" reports an invalid key in Spanish', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: { type: 'authentication_error' } }), {
          status: 401,
        }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<AssistantSettingsSection />)
    await user.type(screen.getByLabelText('Clave de Anthropic'), KEY)
    await user.click(screen.getByRole('button', { name: 'Probar' }))

    expect(await screen.findByText(/La clave no es válida/)).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toMatch(
      /^https:\/\/api\.anthropic\.com\//,
    )
  })
})

describe('AssistantPanel', () => {
  it('without a key, points to Ajustes instead of a chat', async () => {
    renderRoute(() => <AssistantPanel open onOpenChange={vi.fn()} onProposeItem={vi.fn()} />)
    expect(await screen.findByRole('dialog', { name: 'Agente' })).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'Poner la clave' })
    expect(link).toHaveAttribute('href', '/settings?seccion=asistente')
    expect(screen.queryByRole('textbox', { name: 'Tu pregunta' })).not.toBeInTheDocument()
  })

  it('with a key, offers the suggested prompts and a composer', async () => {
    saveAssistantSettings({ apiKey: KEY, model: 'claude-sonnet-5-5' })
    renderRoute(() => <AssistantPanel open onOpenChange={vi.fn()} onProposeItem={vi.fn()} />)
    expect(await screen.findByRole('button', { name: '¿Qué hago hoy?' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Tu pregunta' })).toBeInTheDocument()
  })

  it('closes with Escape', async () => {
    const onOpenChange = vi.fn()
    const user = userEvent.setup()
    renderRoute(() => (
      <AssistantPanel open onOpenChange={onOpenChange} onProposeItem={vi.fn()} />
    ))
    await screen.findByRole('dialog', { name: 'Agente' })
    await user.keyboard('{Escape}')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('renders nothing while closed', () => {
    renderRoute(() => (
      <AssistantPanel open={false} onOpenChange={vi.fn()} onProposeItem={vi.fn()} />
    ))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('AcademicShell entry point', () => {
  it('shows the sparkle button only when the shell is given onAssistant', async () => {
    const onAssistant = vi.fn()
    const user = userEvent.setup()
    renderRoute(() => (
      <AcademicShell onQuickCapture={vi.fn()} onSearch={vi.fn()} onAssistant={onAssistant}>
        <p>contenido</p>
      </AcademicShell>
    ))
    const buttons = await screen.findAllByRole('button', { name: 'Abrir asistente' })
    await user.click(buttons[0]!)
    expect(onAssistant).toHaveBeenCalledTimes(1)
  })
})
