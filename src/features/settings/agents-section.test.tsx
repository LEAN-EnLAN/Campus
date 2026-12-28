import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ASSISTANT_STORAGE_KEY, readAssistantKeys } from '@/features/assistant/storage'

import { AgentsSection } from './agents-section'

const KEY = 'gsk_agents-test-9876'
let status = 200
let asked: { url: string; key: string | null }[] = []

beforeEach(() => {
  localStorage.clear()
  status = 200
  asked = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input)
      const key = new Headers(init?.headers).get('authorization')
      asked.push({ url, key })
      if (url.startsWith('https://api.')) return new Response('{"data":[]}', { status })
      return new Response('', { status: 503 })
    }),
  )
})
afterEach(() => vi.unstubAllGlobals())

async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AgentsSection />
    </QueryClientProvider>,
  )
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: /^Groq/ }))
  const pane = screen.getByRole('group', { name: 'Groq' })
  // The list that ships with Campus answers when models.dev does not.
  await within(pane).findByRole('button', { name: /^Modelo:/ })
  return { user, pane }
}

async function connect({ user, pane }: Awaited<ReturnType<typeof mount>>) {
  await user.type(within(pane).getByLabelText('Clave'), KEY)
  await user.click(within(pane).getByRole('button', { name: 'Conectar' }))
}

describe('Ajustes → Agentes', () => {
  it('tries a key, keeps it on this device and shows only its end', async () => {
    const view = await mount()
    await connect(view)

    expect(await within(view.pane).findByText('…9876')).toBeInTheDocument()
    expect(within(view.pane).getByText('Responde')).toBeInTheDocument()
    expect(document.body.innerHTML).not.toContain(KEY)
    expect(readAssistantKeys()).toMatchObject({
      answers: 'groq',
      keys: { groq: { apiKey: KEY } },
    })
  })

  it('sends the key to its company and to nobody else', async () => {
    await connect(await mount())
    await screen.findByText('…9876')
    const told = asked.filter((one) => one.key?.includes(KEY))
    expect(told.length).toBeGreaterThan(0)
    expect(told.every((one) => one.url.startsWith('https://api.groq.com/'))).toBe(true)
  })

  it('does not keep a key the company turned down', async () => {
    status = 401
    const view = await mount()
    await connect(view)
    expect(await within(view.pane).findByText(/clave de Groq no es válida/)).toBeInTheDocument()
    expect(localStorage.getItem(ASSISTANT_STORAGE_KEY)).toBeNull()
  })

  it('deletes the key', async () => {
    const view = await mount()
    await connect(view)
    await view.user.click(await within(view.pane).findByRole('button', { name: 'Borrar' }))
    expect(localStorage.getItem(ASSISTANT_STORAGE_KEY)).toBeNull()
    expect(within(view.pane).getByRole('button', { name: 'Conectar' })).toBeInTheDocument()
  })

  it('finds a model by name and picks it with Enter', async () => {
    const { user, pane } = await mount()
    await user.click(within(pane).getByRole('button', { name: /^Modelo:/ }))
    const box = await screen.findByRole('searchbox', { name: 'Buscar modelo' })
    const names = () =>
      within(screen.getByRole('dialog'))
        .getAllByRole('listitem')
        .map((one) => one.querySelector('.models-name')!.textContent)
    const wanted = names().at(-1)!
    await user.type(box, wanted)
    const first = names()[0]!
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(pane).getByRole('button', { name: /^Modelo:/ })).toHaveTextContent(first)
  })

  it('leaves the keyboard in the pane when the button pressed goes away', async () => {
    const view = await mount()
    await connect(view)
    const erase = await within(view.pane).findByRole('button', { name: 'Borrar' })
    expect(view.pane).toHaveFocus()
    erase.focus()
    await view.user.keyboard('{Enter}')
    expect(view.pane).toHaveFocus()
  })

  it('never sends the key of one company to another', async () => {
    const { user, pane } = await mount()
    await user.type(within(pane).getByLabelText('Clave'), 'sk-ant-api03-prueba')
    await user.click(within(pane).getByRole('button', { name: 'Conectar' }))
    expect(within(pane).getByRole('alert')).toHaveTextContent('Esa clave es de Anthropic.')
    expect(asked.filter((one) => one.key)).toEqual([])
    expect(localStorage.getItem(ASSISTANT_STORAGE_KEY)).toBeNull()
  })

  it('keeps a key it could not try, and says why', async () => {
    status = 503
    const view = await mount()
    await connect(view)
    expect(await within(view.pane).findByText('…9876')).toBeInTheDocument()
    expect(within(view.pane).getByRole('alert')).toHaveTextContent(/^Groq tuvo un problema/)
  })

  it('says so when this browser keeps nothing', async () => {
    const view = await mount()
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    await connect(view)
    expect(await within(view.pane).findByText(/no deja guardar/)).toBeInTheDocument()
    expect(within(view.pane).getByRole('button', { name: 'Conectar' })).toBeEnabled()
    full.mockRestore()
  })

  it('Enter with nothing typed changes no model', async () => {
    const { user, pane } = await mount()
    const button = within(pane).getByRole('button', { name: /^Modelo:/ })
    const before = button.textContent
    await user.click(button)
    await screen.findByRole('searchbox', { name: 'Buscar modelo' })
    await user.keyboard('{Enter}{Escape}')
    expect(button).toHaveTextContent(before!)
  })

  it('puts what costs nothing first, and finds it as "gratis"', async () => {
    const { user } = await mount()
    await user.click(screen.getByRole('button', { name: /^OpenRouter/ }))
    const pane = screen.getByRole('group', { name: 'OpenRouter' })
    await user.click(await within(pane).findByRole('button', { name: /^Modelo:/ }))
    const rows = () => within(screen.getByRole('dialog')).getAllByRole('listitem')
    expect(rows()[0]).toHaveTextContent('Gratis')
    const all = rows().length
    await user.type(screen.getByRole('searchbox', { name: 'Buscar modelo' }), 'gratis')
    expect(rows().length).toBeLessThan(all)
    expect(rows().every((row) => row.textContent!.includes('Gratis'))).toBe(true)
  })
})
