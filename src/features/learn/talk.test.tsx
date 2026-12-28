import { act, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/toast'
import type * as AgentClient from '@/lib/agent/client'
import type { FilesAccess } from '@/lib/files/context'
import type * as VoiceClient from '@/lib/voice/client'

import { leaveTalk, openTalk, retryTalk, startTalk, stopOpening, useTalk } from './talk'
import { TalkView } from './talk-view'

const run = vi.hoisted(() => vi.fn())
const voice = vi.hoisted(() => ({
  makeRecording: vi.fn(),
  voiceStatus: vi.fn(),
  readRecording: vi.fn(),
  stopRecording: vi.fn(),
}))
vi.mock('@/lib/agent/client', async (original) => ({
  ...(await original<typeof AgentClient>()),
  runAgent: run,
}))
vi.mock('@/lib/voice/client', async (original) => ({
  ...(await original<typeof VoiceClient>()),
  ...voice,
}))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/x">{children}</a>,
  useNavigate: () => vi.fn(),
}))
vi.mock('@/lib/runtime/workspace', () => ({ useWorkspace: () => ({ vaultId: 'v' }) }))

const PLAN = 'TITULO: La derivada\nPARTES: qué mide; un ejemplo\nBUSCAR: derivada; pendiente'
const SCRIPT =
  'ANA: Hoy vemos la derivada. [1]\nLEO: ¿Y eso?\nANA: Mide un cambio. [2]\nLEO: Ah, el velocímetro.'
const says = (...texts: string[]) =>
  run.mockImplementation(({ onEvent }: { onEvent: (e: unknown) => void }) => {
    onEvent({ type: 'text', text: texts.shift() ?? '' })
    return Promise.resolve({ ok: true, reason: 'completed', sessionId: 's' })
  })
const job = (change: object) => ({
  speaks: true,
  local: { state: 'ready', bytes: 1, total: 1, problem: null },
  recording: false,
  job: {
    id: 7,
    vault: 'v',
    title: 'La derivada',
    done: 4,
    total: 4,
    path: 'Audios/La derivada.m4a',
    seconds: 9,
    marks: [0, 2, 3, 6],
    problem: null,
    ...change,
  },
})
const passage = (text: string) => ({ path: 'A/Unidad 1.pdf', page: 2, heading: null, text })
const files = { writeNote: vi.fn(), readNote: vi.fn() }
const saved = vi.fn()
const start = (film?: 'commons' | 'codex') =>
  startTalk({
    film,
    topic: 'derivadas',
    subject: 'Análisis',
    who: { kind: 'agent', agent: 'claude', vault: 'v' },
    vault: 'v',
    files: files as unknown as FilesAccess,
    lookUp: (query) => Promise.resolve([passage(query), passage('repetido')]),
    onSaved: saved,
  })
const now = () => {
  const { result, unmount } = renderHook(() => useTalk())
  unmount()
  return result.current
}

beforeEach(() => {
  vi.clearAllMocks()
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  files.writeNote.mockResolvedValue({})
  voice.makeRecording.mockResolvedValue({ ...job({ done: 0, path: null }), recording: true })
  voice.voiceStatus.mockResolvedValue(job({}))
  voice.readRecording.mockResolvedValue(new Blob(['x']))
})
afterEach(() => act(leaveTalk))

it('plans, looks, writes and records, and keeps the words beside the sound', async () => {
  says(PLAN, SCRIPT)
  start()
  await vi.waitFor(() => expect(now()?.media).not.toBeNull(), { timeout: 3000 })
  expect(now()).toMatchObject({ title: 'La derivada', stage: null, error: null })
  // Given once, though two searches found it.
  expect(now()!.passages.map((p) => p.text)).toEqual(['derivada', 'pendiente', 'repetido'])
  // Nobody says a number of a source out loud.
  expect(voice.makeRecording).toHaveBeenCalledWith(
    'v',
    'La derivada',
    [
      { who: 0, text: 'Hoy vemos la derivada.' },
      { who: 1, text: '¿Y eso?' },
      { who: 0, text: 'Mide un cambio.' },
      { who: 1, text: 'Ah, el velocímetro.' },
    ],
    undefined,
  )
  const [path, note, before] = files.writeNote.mock.calls[0]!
  expect([path, before]).toEqual(['Audios/La derivada.md', null])
  expect(note).toContain('**Leo** 0:06  \nAh, el velocímetro.')
  expect(note).toContain('## Fuentes')
  expect(saved).toHaveBeenCalledWith(path, note)
})

it('makes a film: what is seen, line by line, and whose the pictures are', async () => {
  says(
    PLAN,
    `ESCENA: TITULO | La derivada\n${SCRIPT.replace('ANA: Mide', 'ESCENA: IMAGEN | speedometer | El velocímetro\nANA: Mide')}`,
  )
  const pictures = [
    { title: 'El velocímetro', credit: 'Ana · CC0 · Wikimedia Commons', page: 'https://x/y' },
  ]
  voice.voiceStatus
    .mockResolvedValueOnce({
      ...job({ done: 4, path: null, drawing: 0.42 }),
      recording: true,
    })
    .mockResolvedValue(job({ path: 'Videos/La derivada.mp4', drawing: 1, pictures }))
  start('commons')
  await vi.waitFor(() => expect(now()).toMatchObject({ stage: 5, drawn: 0.42 }), {
    timeout: 3000,
  })
  await vi.waitFor(() => expect(now()?.media).not.toBeNull(), { timeout: 3000 })
  // Nobody says a scene out loud.
  expect(now()!.lines).toHaveLength(4)
  expect(voice.makeRecording.mock.calls[0]![3]).toEqual({
    pictures: 'commons',
    scenes: [
      { line: 0, kind: 'title', title: 'La derivada' },
      { line: 2, kind: 'image', title: 'El velocímetro', find: 'speedometer' },
    ],
  })
  const [path, note] = files.writeNote.mock.calls[0]!
  expect(path).toBe('Videos/La derivada.md')
  expect(note).toContain('![[La derivada.mp4]]')
  expect(note).toContain('- El velocímetro: [Ana · CC0 · Wikimedia Commons](https://x/y)')

  render(
    <ToastProvider>
      <TalkView talk={now()!} />
    </ToastProvider>,
  )
  expect(screen.getByLabelText('La derivada', { selector: 'video' })).toHaveAttribute(
    'src',
    'blob:x',
  )
  expect(screen.getByRole('button', { name: 'Pantalla completa' })).toBeVisible()
})

it('does not write again what is written when the voice fails', async () => {
  says(PLAN, SCRIPT)
  voice.voiceStatus.mockResolvedValueOnce(job({ path: null, problem: 'no_space' }))
  start()
  await vi.waitFor(() => expect(now()?.error).toBe('No queda lugar en el disco.'), {
    timeout: 3000,
  })
  expect(now()!.lines).toHaveLength(4)
  retryTalk()
  await vi.waitFor(() => expect(now()?.media).not.toBeNull(), { timeout: 3000 })
  expect(run).toHaveBeenCalledTimes(2)
})

it('stops the voice when the student leaves', async () => {
  says(PLAN, SCRIPT)
  voice.voiceStatus.mockResolvedValue({ ...job({ done: 1, path: null }), recording: true })
  start()
  await vi.waitFor(() => expect(now()?.done).toBe(1), { timeout: 3000 })
  leaveTalk()
  expect(voice.stopRecording).toHaveBeenCalled()
  expect(now()).toBeNull()
})

it('says so when the script came back as something else', async () => {
  says(PLAN, 'No puedo ayudarte con eso.')
  start()
  await vi.waitFor(() => expect(now()?.error).toMatch(/guion/))
  expect(voice.makeRecording).not.toHaveBeenCalled()
})

it('opens one from before and plays it from any line', async () => {
  files.readNote.mockResolvedValue({
    contents: '# La derivada\n\n**Ana** 0:00  \nHola.\n\n**Leo** 1:05  \nDale.\n',
    mtimeMs: 1,
  })
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue()
  expect(await openTalk(files as unknown as FilesAccess, 'v', 'Audios/La derivada.m4a')).toBe(
    true,
  )
  render(
    <ToastProvider>
      <TalkView talk={now()!} />
    </ToastProvider>,
  )
  expect(screen.getByRole('heading', { name: 'La derivada' })).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Leo, desde 1:05' }))
  expect(play).toHaveBeenCalled()
  expect(screen.getByRole('slider', { name: 'Por dónde va' })).toHaveAttribute(
    'aria-valuetext',
    expect.stringContaining('1:05'),
  )
  await userEvent.click(screen.getByRole('button', { name: 'Velocidad: 1×' }))
  expect(screen.getByRole('button', { name: 'Velocidad: 1,25×' })).toBeVisible()

  voice.readRecording.mockResolvedValue(null)
  expect(await openTalk(files as unknown as FilesAccess, 'v', 'Audios/no.m4a')).toBe(false)
})

it('one question nobody answers does not throw away a recording', async () => {
  says(PLAN, SCRIPT)
  voice.voiceStatus.mockResolvedValueOnce(null)
  start()
  await vi.waitFor(() => expect(now()?.media).not.toBeNull(), { timeout: 3000 })
  expect(now()!.error).toBeNull()
  expect(voice.stopRecording).not.toHaveBeenCalled()
})

it('does not stop what another window is recording', async () => {
  says(PLAN, SCRIPT)
  voice.makeRecording.mockResolvedValue(null)
  start()
  await vi.waitFor(() => expect(now()?.error).toMatch(/otro/), { timeout: 3000 })
  leaveTalk()
  expect(voice.stopRecording).not.toHaveBeenCalled()
})

it('left just as the voice was starting, it is stopped and not made in secret', async () => {
  says(PLAN, SCRIPT)
  let begin = (_: unknown) => undefined as void
  voice.makeRecording.mockReturnValue(new Promise((resolve) => (begin = resolve)))
  start()
  await vi.waitFor(() => expect(voice.makeRecording).toHaveBeenCalled(), { timeout: 3000 })
  leaveTalk()
  voice.stopRecording.mockClear()
  begin({ ...job({ done: 0, path: null }), recording: true })
  await vi.waitFor(() => expect(voice.stopRecording).toHaveBeenCalled())
})

it('when another window took the voice, that one is left alone', async () => {
  says(PLAN, SCRIPT)
  voice.voiceStatus.mockResolvedValue({ ...job({ id: 8, path: null }), recording: true })
  start()
  await vi.waitFor(() => expect(now()?.error).not.toBeNull(), { timeout: 3000 })
  expect(voice.stopRecording).not.toHaveBeenCalled()
})

it('one that is being brought is not brought any more once the list is left', async () => {
  let arrive = (_: Blob | null) => {}
  voice.readRecording.mockImplementation(
    () => new Promise<Blob | null>((resolve) => (arrive = resolve)),
  )
  files.readNote.mockResolvedValue({ contents: '' })
  const opening = openTalk(files as unknown as FilesAccess, 'v', 'Videos/La pila.mp4')
  const signal = voice.readRecording.mock.calls[0]![2] as AbortSignal
  expect(signal.aborted).toBe(false)
  stopOpening()
  expect(signal.aborted).toBe(true)
  arrive(null)
  // Nothing went wrong: there is nothing to say.
  expect(await opening).toBe(true)
  expect(now()).toBeNull()
})
