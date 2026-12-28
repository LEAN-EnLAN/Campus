import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/toast'
import { EMPTY_STUDY, type StudyData } from '@/domain/study-data'
import type * as AgentClient from '@/lib/agent/client'

import { leaveAnswers } from './answer'
import { leaveLesson, putAway } from './lesson'
import { LearnScreen, type LearnMode } from './learn-screen'

const world = vi.hoisted(() => ({
  who: null as unknown,
  study: null as unknown as StudyData,
  run: vi.fn(),
  files: null as unknown,
  told: true,
  loading: false,
  where: '/Facultad' as string | null,
}))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/x">{children}</a>,
  useNavigate: () => vi.fn(),
}))
vi.mock('@/features/academic/queries', () => ({
  useAcademicPlan: () => ({ views: [], subjectById: new Map() }),
}))
vi.mock('@/lib/runtime/workspace', () => ({ useWorkspace: () => ({ vaultId: 'v' }) }))
vi.mock('@/lib/files/context', () => ({
  useFiles: () => world.files,
  useFilesPlace: () => world.where,
}))
vi.mock('./use-sources', () => ({
  useSources: () => ({
    vaultId: 'v',
    state: null,
    within: [],
    lookUp: () =>
      Promise.resolve([
        { path: 'Física/Unidad 2.pdf', page: 3, heading: 'Ley de Ohm', text: 'V = I · R' },
      ]),
  }),
}))
vi.mock('./use-teacher', () => ({
  useTeacher: () => ({
    who: world.who,
    isLoading: world.loading,
    told: world.told,
    toldKey: null,
    ear: null,
  }),
}))
vi.mock('@/features/study/use-study', () => ({
  useStudy: () => ({
    available: true,
    data: world.study,
    change: (change: (data: StudyData) => StudyData) => {
      world.study = change(world.study)
      return Promise.resolve()
    },
  }),
}))
vi.mock('@/lib/agent/client', async (original) => ({
  ...(await original<typeof AgentClient>()),
  runAgent: world.run,
}))

beforeEach(() => {
  // Past midnight a study day and a day on the wall are not the same one.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-08-10T15:00:00') })
  world.who = null
  world.files = null
  world.told = true
  world.loading = false
  world.where = '/Facultad'
  localStorage.clear()
  world.study = EMPTY_STUDY
  window.scrollTo = vi.fn()
})
afterEach(() => {
  act(() => {
    leaveLesson()
    leaveAnswers()
  })
  vi.useRealTimers()
})

const client = new QueryClient()
const screenOf = (mode?: LearnMode) => (
  <QueryClientProvider client={client}>
    <ToastProvider>
      <LearnScreen mode={mode} />
    </ToastProvider>
  </QueryClientProvider>
)
const open = (mode?: LearnMode) => render(screenOf(mode))

it('without anyone to teach there is a sample, and it leaves nothing behind', async () => {
  const user = userEvent.setup()
  open()
  await user.click(screen.getByRole('button', { name: 'Probarla' }))
  // By keyboard, right every time.
  for (const [i, key] of ['b', 'c', 'a', 'c', '2'].entries()) {
    const step = await screen.findByRole('region', { name: `Paso ${i + 1}` })
    await vi.waitFor(() => expect(within(step).getAllByRole('button')[0]).toBeEnabled())
    await user.keyboard(key)
  }
  expect(await screen.findByText('Lo sabés')).toBeInTheDocument()
  expect(screen.getByText('de 5')).toBeInTheDocument()
  expect(screen.queryByText('Para repasar')).toBeNull()
  expect(world.study.lessons).toEqual([])
}, 10_000)

it('a real lesson is kept, with the day it comes back', async () => {
  const user = userEvent.setup()
  world.who = { kind: 'agent', name: 'Claude', agent: 'claude', vault: 'v' }
  const says = [
    'PREGUNTA: ¿Qué es un límite?',
    'RESULTADO: bien\nEso.\n\nFIN\nSABÉS: la idea\nREPASÁ: la notación',
  ]
  world.run.mockReset().mockImplementation(({ onEvent }: { onEvent: (e: unknown) => void }) => {
    onEvent({ type: 'text', text: says.shift() })
    return Promise.resolve({ ok: true, reason: 'completed', sessionId: 's' })
  })
  open()
  await user.type(
    screen.getByRole('textbox', { name: 'Qué querés entender' }),
    'Límites{Enter}',
  )
  await user.type(await screen.findByRole('textbox', { name: 'Tu respuesta' }), 'a{Enter}')
  expect(await screen.findByText('la notación')).toBeInTheDocument()
  expect(world.study.lessons).toMatchObject([
    { topic: 'Límites', right: 1, answers: 1, rung: 1 },
  ])
  await user.click(screen.getByRole('button', { name: 'Listo' }))
  expect(screen.getByRole('button', { name: /Límites.*En 3 días/ })).toBeInTheDocument()
})

it('the plan is there from the first step, and what was learned stays as a map', async () => {
  const user = userEvent.setup()
  world.who = { kind: 'agent', name: 'Claude', agent: 'claude', vault: 'v' }
  const says = [
    'PLAN: Carga; Ley de Ohm\nIDEA: Ley de Ohm\nPREGUNTA: ¿Qué relaciona?',
    'RESULTADO: mal\nTodavía no.\n\nFIN\nSABÉS: Carga\nREPASÁ: Ley de Ohm',
    'PLAN: Carga; Ley de Ohm\nIDEA: Ley de Ohm\nPREGUNTA: ¿Y ahora?',
  ]
  world.run.mockReset().mockImplementation(({ onEvent }: { onEvent: (e: unknown) => void }) => {
    onEvent({ type: 'text', text: says.shift() })
    return Promise.resolve({ ok: true, reason: 'completed', sessionId: 's' })
  })
  open()
  await user.type(
    screen.getByRole('textbox', { name: 'Qué querés entender' }),
    'Circuitos{Enter}',
  )
  const plan = await screen.findByRole('list', { name: 'El plan' })
  expect(within(plan).getByRole('listitem', { name: 'Ley de Ohm, sin ver' })).toHaveAttribute(
    'data-here',
  )
  await user.type(await screen.findByRole('textbox', { name: 'Tu respuesta' }), 'a{Enter}')
  await user.click(await screen.findByRole('button', { name: 'Listo' }))

  const map = screen.getByRole('list', { name: 'Ideas de Circuitos' })
  expect(within(map).getByRole('button', { name: 'Carga, ya la sabés' })).toBeInTheDocument()
  await user.click(within(map).getByRole('button', { name: 'Ley de Ohm, todavía no' }))
  await screen.findByRole('list', { name: 'El plan' })
  expect(world.run.mock.lastCall![0]).toMatchObject({
    prompt: expect.stringContaining('Hoy quiero ver esta idea: Ley de Ohm') as string,
  })
})

it('an answer shows what it leans on, beside its number', async () => {
  const user = userEvent.setup()
  world.who = { kind: 'agent', name: 'Claude', agent: 'claude', vault: 'v' }
  world.files = {}
  world.told = false
  world.run.mockReset().mockImplementation(({ onEvent }: { onEvent: (e: unknown) => void }) => {
    onEvent({ type: 'text', text: 'La tensión es **proporcional** a la corriente [1].' })
    return Promise.resolve({ ok: true, reason: 'completed', sessionId: 's' })
  })
  open('respuesta')
  await user.type(
    screen.getByRole('textbox', { name: 'Qué querés saber' }),
    '¿Qué dice Ohm?{Enter}',
  )
  // Nothing of theirs leaves before they know where it goes.
  expect(world.run).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Dale, preguntar' }))
  await user.click(await screen.findByRole('button', { name: 'Fuente 1: Unidad 2, página 3' }))
  const source = screen.getByRole('dialog', { name: 'Unidad 2' })
  expect(within(source).getByText('Página 3 · Ley de Ohm')).toBeInTheDocument()
  expect(within(source).getByText('V = I · R')).toBeInTheDocument()
})

it('waits for who answers instead of saying there is nobody', async () => {
  const user = userEvent.setup()
  world.files = {}
  world.loading = true
  world.run.mockReset().mockResolvedValue({ ok: true, reason: 'completed', sessionId: 's' })
  const { rerender } = open('respuesta')
  await user.type(screen.getByRole('textbox', { name: 'Qué querés saber' }), 'Ohm{Enter}')
  expect(screen.queryByText(/Elegí quién/)).toBeNull()
  world.loading = false
  world.who = { kind: 'agent', name: 'Claude', agent: 'claude', vault: 'v' }
  rerender(screenOf('respuesta'))
  expect(await screen.findByRole('heading', { name: 'Ohm' })).toBeInTheDocument()
})

it('without a folder there is nothing to answer from, and it is not offered', () => {
  open('respuesta')
  expect(screen.getByRole('heading', { name: '¿Qué querés entender?' })).toBeInTheDocument()
  const ways = within(screen.getByRole('group', { name: 'Cómo' }))
  expect(ways.getByRole('button', { name: 'Investigar' })).toBeInTheDocument()
  expect(ways.queryByRole('button', { name: 'Respuesta' })).toBeNull()
})

/** Each run says the next of these. */
const says = (...lines: (string | null)[]) => {
  world.who = { kind: 'agent', name: 'Claude', agent: 'claude', vault: 'v' }
  world.run.mockReset().mockImplementation(({ onEvent }: { onEvent: (e: unknown) => void }) => {
    const text = lines.shift()
    if (text) onEvent({ type: 'text', text })
    return Promise.resolve({ ok: Boolean(text), reason: 'completed', sessionId: 's' })
  })
}

it('half an answer is still there after a look at the step before, or at another screen', async () => {
  const user = userEvent.setup()
  says('PREGUNTA: ¿Qué es un límite?', 'RESULTADO: bien\nEso.\nPREGUNTA: ¿Y una derivada?')
  const { unmount } = open()
  await user.type(
    screen.getByRole('textbox', { name: 'Qué querés entender' }),
    'Límites{Enter}',
  )
  await user.type(await screen.findByRole('textbox', { name: 'Tu respuesta' }), 'a{Enter}')
  await screen.findByText('¿Y una derivada?')
  await user.type(await screen.findByRole('textbox', { name: 'Tu respuesta' }), 'la pend')
  await user.click(screen.getByRole('button', { name: 'Paso 1, bien' }))
  expect(screen.queryByRole('textbox')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Paso 2' }))
  expect(screen.getByRole('textbox', { name: 'Tu respuesta' })).toHaveValue('la pend')
  unmount()
  open()
  expect(screen.getByRole('textbox', { name: 'Tu respuesta' })).toHaveValue('la pend')
})

it('a lesson left by mistake can be gone back to, and the keyboard goes along', async () => {
  const user = userEvent.setup()
  says('PREGUNTA: ¿Qué es un límite?', 'RESULTADO: bien\nEso.\nPREGUNTA: ¿Y una derivada?')
  open()
  await user.type(
    screen.getByRole('textbox', { name: 'Qué querés entender' }),
    'Límites{Enter}',
  )
  await user.type(await screen.findByRole('textbox', { name: 'Tu respuesta' }), 'a{Enter}')
  await screen.findByText('¿Y una derivada?')
  await user.click(screen.getByRole('button', { name: 'Salir' }))
  expect(screen.getByRole('heading', { name: '¿Qué querés entender?' })).toHaveFocus()
  // What was asked was sent: it does not come back to the box.
  expect(screen.getByRole('textbox', { name: 'Qué querés entender' })).toHaveValue('')
  await user.click(screen.getByRole('button', { name: 'Deshacer' }))
  expect(screen.getByText('¿Y una derivada?')).toBeInTheDocument()
})

it('a question written under one that failed is asked, not lost', async () => {
  const user = userEvent.setup()
  world.files = {}
  says(null, 'Es proporcional [1].')
  open('respuesta')
  await user.type(screen.getByRole('textbox', { name: 'Qué querés saber' }), 'Ohm{Enter}')
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  await user.type(screen.getByRole('textbox', { name: 'Otra pregunta' }), 'Kirchhoff{Enter}')
  expect(await screen.findByRole('heading', { name: 'Kirchhoff' })).toBeInTheDocument()
  expect(await screen.findByRole('list', { name: 'Fuentes' })).toBeInTheDocument()
})

it('notes do not go to a company before it is said, in a lesson either', async () => {
  const user = userEvent.setup()
  world.files = {}
  world.who = {
    kind: 'key',
    name: 'Claude',
    settings: { provider: 'anthropic', apiKey: 'x', model: 'm' },
  }
  open()
  await user.click(screen.getByRole('button', { name: 'Con mis apuntes' }))
  await user.type(
    screen.getByRole('textbox', { name: 'Qué querés entender' }),
    'Límites{Enter}',
  )
  expect(screen.getByRole('group', { name: 'Antes de la primera pregunta' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'No' }))
  // What was written is still there, and the keyboard with it.
  expect(screen.getByRole('textbox', { name: 'Qué querés entender' })).toHaveFocus()
})

it('an answer is one note, however many times it is looked at, until there is more of it', async () => {
  const user = userEvent.setup()
  const writeNote = vi.fn(() => Promise.resolve({}))
  const stat = vi.fn((): Promise<object | null> => Promise.resolve({ mtimeMs: 1 }))
  world.files = { writeNote, stat }
  says('Es proporcional [1].', 'Siempre no.')
  const { unmount } = open('respuesta')
  await user.type(screen.getByRole('textbox', { name: 'Qué querés saber' }), 'Ohm{Enter}')
  await screen.findByRole('list', { name: 'Fuentes' })
  await user.click(screen.getByRole('button', { name: 'Guardar en Notas' }))
  await screen.findByText('Guardada en Notas.')
  unmount()
  open('respuesta')
  const save = () => screen.getByRole('button', { name: 'Guardar en Notas' })
  expect(save()).toBeDisabled()
  await user.type(screen.getByRole('textbox', { name: 'Otra pregunta' }), '¿Siempre?{Enter}')
  await screen.findByText('Siempre no.')
  await vi.waitFor(() => expect(save()).toBeEnabled())
  expect(writeNote).toHaveBeenCalledTimes(1)

  // Deleted from the folder, it can be saved again.
  await user.click(save())
  await vi.waitFor(() => expect(save()).toBeDisabled())
  stat.mockResolvedValue(null)
  cleanup()
  open('respuesta')
  await vi.waitFor(() => expect(save()).toBeEnabled())
})

/** The page is loaded again: what only lived in it is gone. */
const reload = (unmount: () => void) => {
  unmount()
  act(putAway)
}

it('a reload half way does not lose the class, and whoever teaches is told what was said', async () => {
  const user = userEvent.setup()
  says(
    'PLAN: Acercarse; Calcular\nIDEA: 1\nPREGUNTA: ¿Qué es un límite?',
    'RESULTADO: bien\nEso.\nPREGUNTA: ¿Y una derivada?',
    'RESULTADO: bien\nTambién.\n\nFIN\nSABÉS: Acercarse\nREPASÁ: nada',
  )
  const { unmount } = open()
  await user.type(
    screen.getByRole('textbox', { name: 'Qué querés entender' }),
    'Límites{Enter}',
  )
  await user.type(await screen.findByRole('textbox', { name: 'Tu respuesta' }), 'cerca{Enter}')
  await screen.findByText('¿Y una derivada?')
  reload(unmount)

  const again = open()
  const kept = screen.getByRole('region', { name: 'Límites' })
  expect(within(kept).getByText('Paso 2')).toBeInTheDocument()
  await user.click(within(kept).getByRole('button', { name: 'Seguir la clase' }))
  // Where it was, without asking anybody anything.
  expect(screen.getByText('¿Y una derivada?')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Paso 1, bien' })).toBeInTheDocument()
  expect(world.run).toHaveBeenCalledTimes(2)
  await user.type(screen.getByRole('textbox', { name: 'Tu respuesta' }), 'la pendiente{Enter}')
  expect(await screen.findByText('Lo sabés')).toBeInTheDocument()
  const { prompt, resume } = world.run.mock.lastCall![0] as { prompt: string; resume?: string }
  expect(resume).toBeUndefined()
  for (const said of ['Tema: Límites', 'YO:\ncerca', '¿Y una derivada?', 'YO:\nla pendiente'])
    expect(prompt).toContain(said)
  expect(prompt).not.toContain('Empezá la clase')
  // It ended: there is nothing to go on with.
  reload(again.unmount)
  open()
  expect(screen.queryByRole('button', { name: 'Seguir la clase' })).toBeNull()
  expect(localStorage.length).toBe(0)
})

it('one that was cut while it was being corrected goes on by itself', async () => {
  const user = userEvent.setup()
  says('PREGUNTA: ¿Qué es un límite?')
  const { unmount } = open()
  await user.type(
    screen.getByRole('textbox', { name: 'Qué querés entender' }),
    'Límites{Enter}',
  )
  await screen.findByRole('textbox', { name: 'Tu respuesta' })
  world.run.mockImplementation(() => new Promise(() => undefined))
  await user.type(screen.getByRole('textbox', { name: 'Tu respuesta' }), 'cerca{Enter}')
  reload(unmount)
  says('RESULTADO: bien\nEso.\nPREGUNTA: ¿Y una derivada?')
  open()
  await user.click(screen.getByRole('button', { name: 'Seguir la clase' }))
  expect(await screen.findByText('¿Y una derivada?')).toBeInTheDocument()
  expect(world.run).toHaveBeenCalledTimes(1)
})

it('a class is of its folder, holds no key, and can be thrown away', async () => {
  const user = userEvent.setup()
  says('PREGUNTA: ¿Qué es un límite?')
  const { unmount, rerender } = open()
  await user.type(
    screen.getByRole('textbox', { name: 'Qué querés entender' }),
    'Límites{Enter}',
  )
  await screen.findByText('¿Qué es un límite?')
  // Another folder, with and without a reload in between.
  world.where = '/Otra'
  rerender(screenOf())
  expect(screen.queryByText('¿Qué es un límite?')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Seguir la clase' })).toBeNull()
  reload(unmount)
  world.where = '/Facultad'
  open()
  await user.click(screen.getByRole('button', { name: 'Descartar' }))
  expect(screen.queryByRole('button', { name: 'Seguir la clase' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Deshacer' }))
  expect(screen.getByRole('button', { name: 'Seguir la clase' })).toBeInTheDocument()
})

it('going back to an answer shows it, also over a class, which waits behind', async () => {
  const user = userEvent.setup()
  world.files = {}
  says('Es proporcional [1].', 'PREGUNTA: ¿Qué es un límite?')
  const { rerender } = open('respuesta')
  await user.type(screen.getByRole('textbox', { name: 'Qué querés saber' }), 'Ohm{Enter}')
  await screen.findByRole('list', { name: 'Fuentes' })
  await user.click(screen.getByRole('button', { name: 'Salir' }))
  rerender(screenOf('clase'))
  await user.type(
    screen.getByRole('textbox', { name: 'Qué querés entender' }),
    'Límites{Enter}',
  )
  await screen.findByText('¿Qué es un límite?')
  await user.click(screen.getByRole('button', { name: 'Deshacer' }))
  expect(screen.getByRole('heading', { name: 'Ohm' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Salir' }))
  expect(screen.getByText('¿Qué es un límite?')).toBeInTheDocument()
})

it('an answer that was left while it arrived can be gone back to', async () => {
  const user = userEvent.setup()
  world.files = {}
  world.who = { kind: 'agent', name: 'Claude', agent: 'claude', vault: 'v' }
  world.run.mockReset().mockImplementation(({ onEvent }: { onEvent: (e: unknown) => void }) => {
    onEvent({ type: 'text', text: 'La tensión es' })
    return new Promise(() => undefined)
  })
  open('respuesta')
  await user.type(screen.getByRole('textbox', { name: 'Qué querés saber' }), 'Ohm{Enter}')
  await screen.findByText('La tensión es')
  await user.click(screen.getByRole('button', { name: 'Salir' }))
  await user.click(screen.getByRole('button', { name: 'Deshacer' }))
  expect(screen.getByText('La tensión es')).toBeInTheDocument()
})
