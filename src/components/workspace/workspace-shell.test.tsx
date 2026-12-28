import { EditorView } from '@codemirror/view'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/toast'
import { askToConfirm } from '@/components/ui/confirm'
import { FilesProvider } from '@/lib/files/context'
import { downloadFile } from '@/lib/download'
import { openSource } from '@/lib/sources/client'
import { VaultError } from '@/lib/vault/errors'
import { workspaceStorageKey } from '@/lib/workspace/model'

import { FakeDisk } from '../../../tests/support/fake-disk'

import { renamedFile } from './file-explorer'
import { WorkspaceShell } from './workspace-shell'

vi.mock('@/components/ui/confirm', () => ({ askToConfirm: vi.fn() }))
const confirm = vi.mocked(askToConfirm)

vi.mock('@/lib/sources/client', () => ({
  openSource: vi.fn(),
  revealSource: vi.fn(),
  pageOf: vi.fn(),
}))
const outside = vi.mocked(openSource)

vi.mock('@/lib/download', () => ({ downloadFile: vi.fn() }))
const download = vi.mocked(downloadFile)

/**
 * The workspace as a student drives it: explorer, tabs, editor, vault.
 * Each test is a gesture that used to lose text or fail without a word.
 */

beforeEach(() => {
  vi.useFakeTimers()
  // Newer Node ships its own `localStorage` global that shadows jsdom's.
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  })
  const empty = () => ({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  })
  Range.prototype.getBoundingClientRect = (() => empty()) as never
  Range.prototype.getClientRects = (() => [] as unknown as DOMRectList) as never
  Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

async function mount(
  disk: FakeDisk,
  props: Partial<Parameters<typeof WorkspaceShell>[0]> = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(
    <QueryClientProvider client={client}>
      <FilesProvider access={disk.access()}>
        <ToastProvider>
          <WorkspaceShell vaultKey={`/vault-${Math.random()}`} {...props} />
        </ToastProvider>
      </FilesProvider>
    </QueryClientProvider>,
  )
  await settle(50)
  return view
}

const viewOf = () => {
  const dom = document.querySelector<HTMLElement>('.cm-editor')
  const view = dom ? EditorView.findFromDOM(dom) : null
  if (!view) throw new Error('no editor open')
  return view
}
const append = (text: string) => {
  const view = viewOf()
  act(() => view.dispatch({ changes: { from: view.state.doc.length, insert: text } }))
}
/** jsdom has no popovers: this is what the browser says when one opens. */
const choose = async (row: string, action: string) => {
  const holder = screen.getAllByRole('button', { name: `Más acciones de ${row}` })[0]!
  const menu = holder.parentElement!.querySelector<HTMLElement>('[popover]')!
  for (const type of ['beforetoggle', 'toggle'])
    fireEvent(menu, Object.assign(new Event(type), { newState: 'open' }))
  fireEvent.click(within(menu).getByRole('button', { name: action, hidden: true }))
  await settle(50)
}
const call = async (field: HTMLElement, name: string) => {
  fireEvent.change(field, { target: { value: name } })
  fireEvent.blur(field)
  await settle(100)
}
const click = async (name: string | RegExp) => {
  // The tree and the tabs: with no note open, the shelf shows the same notes again.
  const place = document.querySelector<HTMLElement>('.shelf')
  const button = screen
    .getAllByRole('button', { name })
    .find((found) => !place?.contains(found))
  fireEvent.click(button!)
  await settle(50)
}

describe('leaving a note with pending edits', () => {
  it('closing the tab saves what was typed a moment ago', async () => {
    const disk = new FakeDisk()
    disk.put('n.md', 'AAA')
    await mount(disk)
    await click('n')
    append('LOSTLOST')
    await settle(300)

    await click('Cerrar n.md')

    expect(disk.contents('n.md')).toBe('AAALOSTLOST')
    expect(screen.queryByRole('button', { name: 'Cerrar n.md' })).toBeNull()
  })

  it('switching to another note saves the first one', async () => {
    const disk = new FakeDisk()
    disk.put('a.md', 'A')
    disk.put('b.md', 'B')
    await mount(disk)
    await click('a')
    append('1')
    await click('b')
    expect(disk.contents('a.md')).toBe('A1')
  })

  it('keeps the tab open when the text cannot be saved and the student says no', async () => {
    const disk = new FakeDisk()
    disk.put('n.md', 'AAA')
    await mount(disk)
    await click('n')
    append('mine')
    disk.externalWrite('n.md', 'theirs')
    confirm.mockResolvedValue(false)

    await click('Cerrar n.md')

    expect(confirm).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Cerrar n.md' })).toBeInTheDocument()
    expect(disk.contents('n.md')).toBe('theirs')

    confirm.mockResolvedValue(true)
    await click('Cerrar n.md')
    expect(screen.queryByRole('button', { name: 'Cerrar n.md' })).toBeNull()
  })

  it('hands the route a guard for leaving /vault', async () => {
    const disk = new FakeDisk()
    disk.put('n.md', 'AAA')
    let guard: (() => Promise<boolean>) | null = null
    await mount(disk, { onGuard: (g) => (guard = g) })
    await click('n')
    append('typed')

    await act(async () => {
      expect(await guard!()).toBe(true)
    })
    expect(disk.contents('n.md')).toBe('AAAtyped')
  })
})

describe('renaming and trashing a folder (DEV-05)', () => {
  it('open tabs follow a renamed folder and keep saving without a banner', async () => {
    const disk = new FakeDisk()
    disk.put('carp/n.md', 'AAA')
    await mount(disk)
    await click(/^carp$/)
    await click('n')
    expect(screen.getByRole('button', { name: 'Cerrar carp/n.md' })).toBeInTheDocument()

    await choose('carp', 'Renombrar carp')
    const input = screen.getByRole('textbox', { name: 'Renombrar carp' })
    fireEvent.change(input, { target: { value: 'carp2' } })
    fireEvent.submit(input.closest('form')!)
    await settle(100)

    expect(screen.getByRole('button', { name: 'Cerrar carp2/n.md' })).toBeInTheDocument()
    append('!')
    await settle(2000)
    expect(disk.contents('carp2/n.md')).toBe('AAA!')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText('Guardado')).toBeInTheDocument()
  })

  it('trashing a folder closes the tabs of the notes inside it', async () => {
    const disk = new FakeDisk()
    disk.put('carp/n.md', 'AAA')
    disk.put('otra.md', 'x')
    await mount(disk)
    await click(/^carp$/)
    await click('n')

    confirm.mockResolvedValue(true)
    await choose('carp', 'Eliminar carp')

    expect(screen.queryByRole('button', { name: 'Cerrar carp/n.md' })).toBeNull()
  })

  it('what was thrown away is in the trash, and goes back to where it was', async () => {
    const disk = new FakeDisk()
    disk.put('carp/n.md', 'AAA')
    disk.put('otra.md', 'x')
    await mount(disk)
    await click(/^carp$/)
    await choose('n.md', 'Eliminar n.md')
    // Something else took its name in the meantime: neither is lost.
    disk.put('carp/n.md', 'BBB')

    // jsdom reads a file with a timer of its own.
    vi.useRealTimers()
    fireEvent.click(screen.getByRole('button', { name: 'Papelera' }))
    const trash = within(screen.getByRole('dialog', { name: 'Papelera' }))
    expect(await trash.findByText('Hoy · carp')).toBeInTheDocument()
    fireEvent.click(trash.getByRole('button', { name: 'Restaurar n' }))
    fireEvent.click(await trash.findByRole('button', { name: 'Abrir n' }))
    expect(disk.contents('carp/n.md')).toBe('BBB')
    expect(disk.contents('carp/n 2.md')).toBe('AAA')

    await waitFor(() => expect(viewOf().state.doc.toString()).toBe('AAA'))
    expect(screen.queryByRole('dialog', { name: 'Papelera' })).toBeNull()
  })

  it('an empty trash says so', async () => {
    const disk = new FakeDisk()
    disk.put('otra.md', 'x')
    await mount(disk)
    await click('Papelera')
    await settle(100)
    expect(screen.getByText('Está vacía.')).toBeInTheDocument()
  })

  it('renaming a folder first saves the open note inside it', async () => {
    const disk = new FakeDisk()
    disk.put('carp/n.md', 'AAA')
    await mount(disk)
    await click(/^carp$/)
    await click('n')
    append('fresh')

    await choose('carp', 'Renombrar carp')
    const input = screen.getByRole('textbox', { name: 'Renombrar carp' })
    fireEvent.change(input, { target: { value: 'carp2' } })
    fireEvent.submit(input.closest('form')!)
    await settle(100)

    expect(disk.contents('carp2/n.md')).toBe('AAAfresh')
  })
})

describe('gestures that fail say so', () => {
  it('"Nota de hoy" on a vault that refuses writes shows a message and opens nothing', async () => {
    const disk = new FakeDisk()
    await mount(disk)
    disk.failNextWith = new VaultError('permission_denied')

    await click(/Nota de hoy/)

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Campus no tiene permiso para hacer eso en esa carpeta.',
    )
    expect(document.querySelector('.cm-editor')).toBeNull()
    expect([...disk.files.keys()]).toEqual([])
  })

  it('"Nota de hoy" opens the existing note instead of overwriting it', async () => {
    const disk = new FakeDisk()
    const now = new Date()
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    disk.put(`Daily/${stamp}.md`, 'already here')
    await mount(disk)

    await click(/Nota de hoy/)
    expect(viewOf().state.doc.toString()).toBe('already here')
    expect(disk.writes).toEqual([])
  })

  it('"Nota de hoy" does not write over a note it could not check', async () => {
    const disk = new FakeDisk()
    const access = disk.access()
    access.stat = async () => {
      throw new VaultError('unavailable')
    }
    const client = new QueryClient()
    render(
      <QueryClientProvider client={client}>
        <FilesProvider access={access}>
          <ToastProvider>
            <WorkspaceShell vaultKey="/v" />
          </ToastProvider>
        </FilesProvider>
      </QueryClientProvider>,
    )
    await settle(50)
    await click(/Nota de hoy/)
    expect(disk.writes).toEqual([])
    expect(screen.getByRole('alert')).toHaveTextContent(/servidor de Campus/)
  })

  it('a name that is taken is one Spanish sentence, and the note keeps its own', async () => {
    const disk = new FakeDisk()
    disk.put('prueba.md', 'x')
    disk.put('otra.md', 'y')
    await mount(disk)
    await click('otra')
    await call(screen.getByRole('textbox', { name: 'Título' }), 'prueba')

    expect(screen.getByRole('alert')).toHaveTextContent('Ya existe algo con ese nombre.')
    expect(screen.getByRole('textbox', { name: 'Título' })).toHaveValue('otra')
    expect(disk.contents('prueba.md')).toBe('x')
    expect(disk.contents('otra.md')).toBe('y')
  })
})

describe('a new note', () => {
  it('is there at once, waiting for its title, and the title is the name of the file', async () => {
    const disk = new FakeDisk()
    disk.put('Mat/x.md', 'x')
    await mount(disk)
    await click('Mat')
    await click('x')
    await click('Nota nueva')
    // Beside the one that was open.
    expect(disk.contents('Mat/Sin título.md')).toBe('')
    const title = screen.getByRole('textbox', { name: 'Título' })
    expect(title).toHaveFocus()
    expect(title).toHaveValue('')

    // The text goes on in the same editor while its file gets its name.
    const before = viewOf()
    append('primera línea')
    fireEvent.change(title, { target: { value: 'Unidad 1: límites' } })
    fireEvent.blur(title)
    append(' y más')
    await settle(2_000)
    expect(viewOf()).toBe(before)
    expect([...disk.files.keys()]).toEqual(['Mat/x.md', 'Mat/Unidad 1 límites.md'])
    expect(disk.contents('Mat/Unidad 1 límites.md')).toMatch(/primera línea y más$/)
    expect(screen.queryByRole('alert')).toBeNull()

    await click('Nota nueva')
    await click('Nota nueva')
    expect(disk.files.has('Mat/Sin título 2.md')).toBe(true)
  })

  it('renaming one takes along the links that name it, and touches nothing else', async () => {
    const disk = new FakeDisk()
    disk.put('Derivadas.md', 'hola')
    disk.put('a.md', 'ver [[Derivadas|esto]] y [[Integrales]]\r\n')
    disk.put('b.md', 'nada')
    await mount(disk)
    await click('Derivadas')
    await call(screen.getByRole('textbox', { name: 'Título' }), 'Derivadas parciales')
    expect(disk.contents('a.md')).toBe('ver [[Derivadas parciales|esto]] y [[Integrales]]\r\n')
    expect(disk.contents('Derivadas parciales.md')).toBe('hola')
    expect(disk.writes).toHaveLength(1)
  })

  it('one thrown away comes back with Deshacer', async () => {
    const disk = new FakeDisk()
    disk.put('n.md', 'hola')
    await mount(disk)
    await click('n')
    append('!')
    await choose('n.md', 'Eliminar n.md')
    expect(disk.files.has('n.md')).toBe(false)
    expect(screen.queryByRole('button', { name: 'Cerrar n.md' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    await settle(100)
    expect(disk.contents('n.md')).toBe('hola!')
    expect(viewOf().state.doc.toString()).toBe('hola!')
  })
})

describe('moving through the notebook', () => {
  it('back and forward go where one was; reading and writing are the same note', async () => {
    const disk = new FakeDisk()
    disk.put('a.md', 'A **fuerte**')
    disk.put('b.md', 'B')
    await mount(disk)
    await click('a')
    await click('b')
    const back = screen.getByRole('button', { name: 'Atrás' })
    const on = screen.getByRole('button', { name: 'Adelante' })
    expect(on).toBeDisabled()
    fireEvent.click(back)
    await settle(50)
    expect(viewOf().state.doc.toString()).toBe('A **fuerte**')
    expect(back).toBeDisabled()
    expect(on).toBeEnabled()

    fireEvent.keyDown(document.body, { key: 'e', metaKey: true })
    await settle(50)
    expect(screen.getByRole('button', { name: 'Leer' })).toHaveAttribute('aria-pressed', 'true')
    expect(viewOf().contentDOM).toHaveAttribute('contenteditable', 'false')
    expect(viewOf().contentDOM).toHaveTextContent('A fuerte')
    expect(screen.queryByRole('toolbar', { name: 'Formato' })).toBeNull()
  })

  it('keeps a file in Adjuntos and shows it in the note', async () => {
    const disk = new FakeDisk()
    disk.put('n.md', 'hola')
    await mount(disk)
    await click('n')
    fireEvent.change(screen.getByLabelText('Archivos para adjuntar'), {
      target: { files: [new File(['png'], 'pizarrón.png', { type: 'image/png' })] },
    })
    await settle(2_000)
    expect(disk.contents('Adjuntos/pizarrón.png')).toBe('png')
    expect(disk.contents('n.md')).toBe('hola\n\n![[pizarrón.png]]\n')
  })
})

describe('the first run', () => {
  it('an empty vault offers one working "Escribir mi primera nota" action', async () => {
    const disk = new FakeDisk()
    await mount(disk)

    // A blank sheet, and nothing to read before writing on it.
    expect(screen.queryByText(/vacío|Todavía no/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Escribir mi primera nota' }))
    await settle(50)
    const title = screen.getByRole('textbox', { name: 'Título' })
    expect(title).toHaveFocus()
    await call(title, 'Primera')

    expect(disk.files.has('Primera.md')).toBe(true)
    expect(document.querySelector('.cm-editor')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Escribir mi primera nota' })).toBeNull()
  })

  it('a vault with notes does not nag, and no longer offers a button that does nothing', async () => {
    const disk = new FakeDisk()
    disk.put('a.md', 'x')
    await mount(disk)
    expect(screen.queryByRole('button', { name: 'Escribir mi primera nota' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Abrir el explorador' })).toBeNull()
  })
})

it('⌘B puts away the explorer with the rail, whoever of the two hears it first', async () => {
  const disk = new FakeDisk()
  disk.put('n.md', 'hola')
  await mount(disk)
  const rail = document.body.appendChild(document.createElement('div'))
  rail.dataset.rail = 'shown'
  // As in a browser: the rail has already changed on the page when the event goes on.
  const answer = () => {
    rail.dataset.rail = rail.dataset.rail === 'shown' ? 'hidden' : 'shown'
  }
  document.addEventListener('keydown', answer)
  const explorer = () => screen.queryByRole('complementary', { name: /Explorador/ })
  try {
    fireEvent.keyDown(document.body, { key: 'b', metaKey: true })
    await settle(50)
    expect(explorer()).toBeNull()
    fireEvent.keyDown(document.body, { key: 'b', metaKey: true })
    await settle(50)
    expect(explorer()).not.toBeNull()
  } finally {
    document.removeEventListener('keydown', answer)
    rail.remove()
  }
})

describe('on a phone', () => {
  it('arrives at the shelf, and Escape closes the explorer that lies over it', async () => {
    vi.stubGlobal('innerWidth', 390)
    try {
      const disk = new FakeDisk()
      disk.put('carp/n.md', 'hola')
      await mount(disk)
      const explorer = () => screen.queryByRole('complementary', { name: /Explorador/ })
      expect(explorer()).toBeNull()
      await click('Abrir explorador')
      expect(explorer()).not.toBeNull()
      fireEvent.keyDown(document.body, { key: 'Escape' })
      expect(explorer()).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('opening a note on request (global search)', () => {
  it('opens the requested note and reports it handled', async () => {
    const disk = new FakeDisk()
    disk.put('carp/n.md', 'hola')
    const handled = vi.fn()
    await mount(disk, { openRequest: 'carp/n.md', onOpenRequestHandled: handled })
    await settle(50)
    expect(viewOf().state.doc.toString()).toBe('hola')
    expect(handled).toHaveBeenCalled()
    expect(within(document.body).getByRole('button', { name: 'Cerrar carp/n.md' })).toBeTruthy()
  })
})

describe('a document is never opened as a note', () => {
  const PDF = '%PDF-1.7 \ufffd\ufffd'
  const withPdf = () => {
    const disk = new FakeDisk()
    disk.put('Mat/Unidad.pdf', PDF)
    disk.put('Mat/n.md', '[[Unidad.pdf]] [[Falta.docx]] [[Tema nuevo]]')
    outside.mockReset().mockResolvedValue(true)
    download.mockReset()
    return disk
  }
  /** Not read, not shown, not written, and no tab for it. */
  const untouched = async (disk: FakeDisk) => {
    await settle(10_000)
    expect(disk.reads.filter((path) => path.endsWith('.pdf'))).toEqual([])
    expect(disk.contents('Mat/Unidad.pdf')).toBe(PDF)
    expect(disk.writes).toEqual([])
    expect(screen.queryByRole('button', { name: /Cerrar .*\.pdf/ })).toBeNull()
  }
  const follow = async (target: string) => {
    const view = viewOf()
    const pos = view.state.doc.toString().indexOf(target)
    vi.spyOn(view, 'posAtCoords').mockReturnValue(pos)
    fireEvent.click(view.contentDOM, { metaKey: true })
    await settle(50)
  }

  it('from the explorer: it opens with its own program', async () => {
    const disk = withPdf()
    await mount(disk, { vaultId: 'v1' })
    await click('Mat')
    await click('Unidad.pdf')
    expect(outside).toHaveBeenCalledWith('v1', 'Mat/Unidad.pdf')
    await untouched(disk)
  })

  it('from a ?note= link, and where nobody can open it, it says so', async () => {
    const disk = withPdf()
    outside.mockResolvedValueOnce(false)
    await mount(disk, { vaultId: 'v1', openRequest: 'Mat/Unidad.pdf' })
    expect(
      screen.getByText('Campus no puede abrir «Unidad.pdf». Abrilo desde la carpeta.'),
    ).toBeInTheDocument()
    await untouched(disk)
  })

  it('where there is no folder it is downloaded', async () => {
    const disk = withPdf()
    await mount(disk, { openRequest: 'Mat/Unidad.pdf' })
    expect(outside).not.toHaveBeenCalled()
    expect(download).toHaveBeenCalledWith('Unidad.pdf', expect.any(Blob), expect.any(String))
    await untouched(disk)
  })

  it('from tabs kept from before', async () => {
    const disk = withPdf()
    const tab = 'Mat/Unidad.pdf'
    localStorage.setItem(
      workspaceStorageKey('/v'),
      JSON.stringify({ panes: [{ id: 'p', tabs: [tab], activeTab: tab }], activePaneId: 'p' }),
    )
    await mount(disk, { vaultKey: '/v', vaultId: 'v1' })
    expect(document.querySelector('.cm-editor')).toBeNull()
    await untouched(disk)
  })

  it('from a wiki link, which makes no note of a document that is missing', async () => {
    const disk = withPdf()
    await mount(disk, { vaultId: 'v1', openRequest: 'Mat/n.md' })
    await follow('Unidad.pdf')
    expect(outside).toHaveBeenCalledWith('v1', 'Mat/Unidad.pdf')
    await follow('Falta.docx')
    expect(screen.getByText('No encontramos «Falta.docx» en tu cuaderno.')).toBeInTheDocument()
    await untouched(disk)
    await follow('Tema nuevo')
    expect(disk.files.has('Tema nuevo.md')).toBe(true)
  })
})

describe('renamedFile', () => {
  it('keeps what the file is, whatever is typed', () => {
    expect(renamedFile('Unidad.pdf', 'Unidad 9')).toBe('Unidad 9.pdf')
    expect(renamedFile('Unidad.pdf', 'Unidad.md')).toBe('Unidad.md.pdf')
    expect(renamedFile('n.md', 'n.pdf')).toBe('n.pdf.md')
    expect(renamedFile('n.md', 'n.txt')).toBe('n.txt')
    expect(renamedFile('Resumen', 'Otro')).toBe('Otro')
  })
})

it('a file another program leaves in the folder reaches the search when the student is back', async () => {
  const disk = new FakeDisk()
  disk.put('n.md', 'hola')
  await mount(disk)
  disk.externalWrite('otra.md', 'x')
  await settle(2_000)
  disk.reads.length = 0
  window.dispatchEvent(new Event('focus'))
  await settle(50)
  expect(disk.reads).toEqual(['otra.md'])
})
