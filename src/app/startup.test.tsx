import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CampusBackend } from '@/lib/backends/types'
import { RuntimeProvider } from '@/lib/runtime/context'
import {
  browserDeviceStore,
  readDeviceConfig,
  rememberVault,
  writeDeviceConfig,
  type DeviceConfig,
  type DeviceStore,
} from '@/lib/runtime/device-config'
import type { RuntimeCapabilities } from '@/lib/runtime/resolve'
import type { CampusRuntime } from '@/lib/runtime/types'
import { VaultError } from '@/lib/vault/errors'
import { NoteDrafts } from '@/lib/workspace/drafts'
import { workspaceStorageKey } from '@/lib/workspace/model'

import { Startup } from './startup'

const VAULT = { path: '/home/estudiante/Campus', name: 'Campus' }

function memoryStore(initial?: DeviceConfig): DeviceStore {
  let value = initial ? JSON.stringify(initial) : null
  return { get: () => value, set: (v) => (value = v) }
}

function mount(over: Partial<RuntimeCapabilities> & { store: DeviceStore }) {
  const caps: RuntimeCapabilities = {
    vaultAvailable: true,
    vaultExists: async () => true,
    openLocal: async (vault) =>
      ({ mode: 'local', vault, backend: {} as CampusBackend }) as CampusRuntime,
    cloudSession: async () => false,
    openCloud: async () => ({ mode: 'cloud', backend: {} as CampusBackend }) as CampusRuntime,
    ...over,
  }
  return render(
    <RuntimeProvider capabilities={caps} fallback={() => <Startup />}>
      <p>app abierta</p>
    </RuntimeProvider>,
  )
}

describe('Startup on a build with a Vault API', () => {
  it('offers the cloud and this computer as the two choices', async () => {
    mount({ store: memoryStore() })

    expect(
      await screen.findByRole('heading', { name: 'Solo en esta computadora, sin cuenta' }),
    ).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'En la nube' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Abrir' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Entrar o crear cuenta' })).toBeTruthy()
    expect(screen.queryByText(/abrí Campus ahí/)).toBeNull()
  })
})

describe('Startup on a hosted build (no Vault API)', () => {
  it('does not offer a Vault that can only fail', async () => {
    mount({ store: memoryStore(), vaultAvailable: false })

    expect(await screen.findByRole('button', { name: 'Entrar o crear cuenta' })).toBeTruthy()
    expect(
      screen.queryByRole('heading', { name: 'Solo en esta computadora, sin cuenta' }),
    ).toBeNull()
    expect(screen.queryByLabelText('Ruta de la carpeta')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Abrir' })).toBeNull()
  })

  it('makes Campus Cloud the primary action', async () => {
    const user = userEvent.setup()
    const openCloud = vi.fn(
      async () => ({ mode: 'cloud', backend: {} as CampusBackend }) as CampusRuntime,
    )
    mount({ store: memoryStore(), vaultAvailable: false, openCloud })

    const button = await screen.findByRole('button', { name: 'Entrar o crear cuenta' })
    // `primary` is the one loud variant (btn-lit); the plain bordered button
    // is what the Vault-first picker uses.
    expect(button.className).toContain('btn-lit ')

    await user.click(button)
    expect(await screen.findByText('app abierta')).toBeTruthy()
    expect(openCloud).toHaveBeenCalledOnce()
  })

  it('a device that remembered a vault lands here, not on a broken state', async () => {
    const store = memoryStore(rememberVault({ recentVaults: [], lastRuntime: null }, VAULT))
    mount({ store, vaultAvailable: false })

    expect(await screen.findByRole('button', { name: 'Entrar o crear cuenta' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText(/No pudimos abrir/)).toBeNull()
    expect(screen.queryByText(/No encontramos/)).toBeNull()
    // The remembered vault is not listed as something to click either.
    expect(screen.queryByRole('button', { name: 'Campus' })).toBeNull()
  })
})

describe('Campus Cloud failing to open', () => {
  it('says the service is not answering, not that the connection is bad, and stays on the picker', async () => {
    const user = userEvent.setup()
    mount({
      store: memoryStore(),
      openCloud: async () => {
        throw new Error('Failed to fetch')
      },
    })

    await user.click(await screen.findByRole('button', { name: 'Entrar o crear cuenta' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Campus Cloud no responde ahora')
    expect(alert).not.toHaveTextContent('Revisá tu conexión')
    expect(
      screen.getByRole('heading', { name: 'Solo en esta computadora, sin cuenta' }),
    ).toBeTruthy()
  })
})

describe('a folder that is not where it was', () => {
  const listFolders = async () => ({
    path: '/home/estudiante',
    parent: null,
    dirs: ['Facultad'],
  })
  const lost = (over: Partial<RuntimeCapabilities> = {}) =>
    mount({
      store: browserDeviceStore(),
      vaultExists: async (path) => path !== VAULT.path,
      listFolders,
      ...over,
    })

  beforeEach(() => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      get length() {
        return kept.size
      },
      key: (i: number) => [...kept.keys()][i] ?? null,
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    })
    writeDeviceConfig(
      browserDeviceStore(),
      rememberVault({ recentVaults: [], lastRuntime: null }, VAULT),
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  it('is shown by the student, and its tabs and unsaved text come along', async () => {
    const user = userEvent.setup()
    new NoteDrafts(VAULT.path, 'a.md').keep('mío', 1)
    localStorage.setItem(workspaceStorageKey(VAULT.path), 'tabs')
    lost()
    await user.click(await screen.findByRole('button', { name: 'Mostrar dónde está' }))
    await screen.findByText('Facultad')
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Usar esta carpeta' }),
    )
    expect(await screen.findByText('app abierta')).toBeInTheDocument()

    const now = '/home/estudiante'
    expect(readDeviceConfig(browserDeviceStore()).recentVaults.map((v) => v.path)).toEqual([
      now,
    ])
    expect(new NoteDrafts(now, 'a.md').latest()?.text).toBe('mío')
    expect(localStorage.getItem(workspaceStorageKey(now))).toBe('tabs')
  })

  it('that turns out not to open keeps everything where it was', async () => {
    const user = userEvent.setup()
    lost({ openLocal: async () => Promise.reject(new VaultError('folder_outside_roots')) })
    await user.click(await screen.findByRole('button', { name: 'Mostrar dónde está' }))
    await screen.findByText('Facultad')
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Usar esta carpeta' }),
    )
    expect(await screen.findByText(/^No encontramos «/)).toBeInTheDocument()
    expect(readDeviceConfig(browserDeviceStore()).recentVaults).toHaveLength(1)
  })

  it('without a picker, the button goes to the path field', async () => {
    const user = userEvent.setup()
    lost({ listFolders: undefined })
    await user.click(await screen.findByRole('button', { name: 'Mostrar dónde está' }))
    expect(screen.getByLabelText('Ruta de la carpeta')).toHaveFocus()
  })
})
