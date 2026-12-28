import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AcademicShell } from '@/components/academic-shell'
import { Modal } from '@/components/ui/modal'
import { sseResponse } from '@/lib/ai/test-sse'

import { renderRoute } from '../../../tests/unit/helpers/render-route'
import { AssistantPanel } from './assistant-panel'
import type * as ContextModule from './context'
import { assistantData } from './fixtures'
import { removeProviderKey, saveProviderKey } from './storage'

const read = vi.hoisted(() => ({ data: null as unknown, isLoading: false, retry: vi.fn() }))
vi.mock('./context', async (importOriginal) => ({
  ...(await importOriginal<typeof ContextModule>()),
  useAssistantData: () => read,
}))

const KEY = 'gsk_ui-test-9876'
const connect = () =>
  saveProviderKey('groq', {
    apiKey: KEY,
    model: 'openai/gpt-oss-120b',
    name: 'GPT OSS 120B',
    low: true,
  })

beforeEach(() => {
  window.localStorage.clear()
  read.data = null
  read.retry.mockClear()
})
afterEach(() => vi.unstubAllGlobals())

describe('AssistantPanel', () => {
  it('without a key, points to Ajustes instead of a chat', async () => {
    renderRoute(() => <AssistantPanel open onOpenChange={vi.fn()} onProposeItem={vi.fn()} />)
    expect(await screen.findByRole('dialog', { name: 'Agente' })).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'Elegir' })
    expect(link).toHaveAttribute('href', '/settings?seccion=asistente')
    expect(screen.queryByRole('textbox', { name: 'Tu pregunta' })).not.toBeInTheDocument()
  })

  it('with a key, offers the suggested prompts and a composer', async () => {
    connect()
    read.data = assistantData()
    renderRoute(() => <AssistantPanel open onOpenChange={vi.fn()} onProposeItem={vi.fn()} />)
    expect(await screen.findByRole('button', { name: '¿Qué hago hoy?' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Tu pregunta' })).toBeInTheDocument()
    expect(screen.getByText(/va a Groq/)).toBeInTheDocument()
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

  it('under another dialog, Escape is for the one on top, and the page stays still', async () => {
    connect()
    read.data = assistantData()
    const onOpenChange = vi.fn()
    const user = userEvent.setup()
    function Both() {
      const [over, setOver] = useState(false)
      return (
        <>
          <button onClick={() => setOver(true)}>otro</button>
          <AssistantPanel open onOpenChange={onOpenChange} onProposeItem={vi.fn()} />
          <Modal open={over} onClose={() => setOver(false)} labelledBy="encima">
            <h2 id="encima">Encima</h2>
            <button>uno</button>
          </Modal>
        </>
      )
    }
    renderRoute(() => <Both />)
    expect(await screen.findByRole('textbox', { name: 'Tu pregunta' })).toHaveFocus()
    fireEvent.click(screen.getByText('otro'))
    await screen.findByRole('dialog', { name: 'Encima' })
    await user.keyboard('{Escape}')
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(document.body.style.overflow).toBe('hidden')
    await user.keyboard('{Escape}')
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('renders nothing while closed', () => {
    renderRoute(() => (
      <AssistantPanel open={false} onOpenChange={vi.fn()} onProposeItem={vi.fn()} />
    ))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('a conversation', () => {
  const open = () => {
    connect()
    read.data = assistantData()
    renderRoute(() => <AssistantPanel open onOpenChange={vi.fn()} onProposeItem={vi.fn()} />)
  }
  const chat = (...pieces: string[]) =>
    sseResponse([
      ...pieces.map(
        (content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`,
      ),
      'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
    ])
  /** Answers when told to, or never: it only ends if whoever asked hangs up. */
  const waiting = () => {
    const signals: AbortSignal[] = []
    const fetcher = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_, reject) => {
          signals.push(init.signal!)
          init.signal!.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          )
        }),
    )
    vi.stubGlobal('fetch', fetcher)
    return { signals, fetcher }
  }
  const suggestion = () => screen.findByRole('button', { name: '¿Qué hago hoy?' })

  it('a failure offers to ask again, and the question is asked once', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(chat('Hoy ', 'nada.'))
    vi.stubGlobal('fetch', fetcher)
    const user = userEvent.setup()
    open()
    await user.click(await suggestion())
    expect(await screen.findByRole('alert')).toHaveTextContent(/clave de Groq no es válida/)
    expect(screen.getByRole('link', { name: 'Ver agentes' })).toHaveAttribute(
      'href',
      '/settings?seccion=asistente',
    )
    await user.click(screen.getByRole('button', { name: 'Probar de nuevo' }))
    expect(await screen.findByText('Hoy nada.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(within(screen.getByRole('log')).getAllByText('¿Qué hago hoy?')).toHaveLength(1)
  })

  it('stops when told to, and the next question can be asked', async () => {
    const { signals } = waiting()
    const user = userEvent.setup()
    open()
    await user.click(await suggestion())
    await user.click(screen.getByRole('button', { name: 'Frenar respuesta' }))
    expect(await screen.findByText('Frenaste la respuesta.')).toBeInTheDocument()
    expect(signals[0]!.aborted).toBe(true)
    expect(screen.getByRole('button', { name: 'Enviar pregunta' })).toBeInTheDocument()
  })

  it('a double click on send does not stop what it sent', async () => {
    const { signals, fetcher } = waiting()
    const user = userEvent.setup()
    open()
    await user.type(await screen.findByRole('textbox', { name: 'Tu pregunta' }), 'Hola')
    await user.dblClick(screen.getByRole('button', { name: 'Enviar pregunta' }))
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce())
    expect(signals[0]!.aborted).toBe(false)
  })

  it('a new conversation begins at once, without the one before', async () => {
    const { signals } = waiting()
    const user = userEvent.setup()
    open()
    await user.click(await suggestion())
    await waitFor(() => expect(signals).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: 'Nueva conversación' }))
    expect(signals[0]!.aborted).toBe(true)
    expect(screen.getByRole('textbox', { name: 'Tu pregunta' })).toHaveFocus()
    await user.click(await suggestion())
    await waitFor(() => expect(signals).toHaveLength(2))
    expect(screen.queryByText('Frenaste la respuesta.')).toBeNull()
    expect(screen.getByRole('button', { name: 'Frenar respuesta' })).toBeInTheDocument()
  })

  it('deleting the key hangs up', async () => {
    const { signals } = waiting()
    const user = userEvent.setup()
    open()
    await user.click(await suggestion())
    await waitFor(() => expect(signals).toHaveLength(1))
    act(() => removeProviderKey('groq'))
    await waitFor(() => expect(signals[0]!.aborted).toBe(true))
  })

  it('data that could not be read is not "nothing to do"', async () => {
    connect()
    const user = userEvent.setup()
    renderRoute(() => <AssistantPanel open onOpenChange={vi.fn()} onProposeItem={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos leer tus fechas')
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(read.retry).toHaveBeenCalledOnce()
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
