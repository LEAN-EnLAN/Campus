import { render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import { useFiles, useFilesPlace, type FilesAccess } from '@/lib/files/context'
import { memoryVaultAccess } from '@/lib/vault/memory-vault-access'

import { AccountFiles } from './account-files'

const world = vi.hoisted(() => ({ userId: null as string | null, mode: 'cloud' }))
const filesOf = vi.hoisted(() => vi.fn())
vi.mock('@/features/auth/auth-context', () => ({ useAuth: () => ({ userId: world.userId }) }))
vi.mock('@/lib/runtime/context', () => ({
  useRuntime: () => ({
    state: { status: 'ready', runtime: { mode: world.mode, filesOf } },
  }),
}))

let seen: (FilesAccess | null)[] = []
function Reader() {
  const files = useFiles()
  seen.push(files)
  return <p>{`${files ? 'con' : 'sin'} notas, ${useFilesPlace()}`}</p>
}
const tree = () => (
  <AccountFiles>
    <Reader />
  </AccountFiles>
)

beforeEach(() => {
  seen = []
  world.mode = 'cloud'
  world.userId = null
  filesOf.mockReset().mockImplementation(() => memoryVaultAccess())
})

it('opens the notebook of whoever signs in, and never hands it to the next one', () => {
  const { rerender } = render(tree())
  expect(screen.getByText('sin notas, null')).toBeInTheDocument()

  world.userId = 'ana'
  rerender(tree())
  expect(screen.getByText('con notas, cuenta:ana')).toBeInTheDocument()
  rerender(tree())
  expect(filesOf).toHaveBeenCalledTimes(1)

  world.userId = 'beto'
  rerender(tree())
  expect(screen.getByText('con notas, cuenta:beto')).toBeInTheDocument()
  expect(filesOf.mock.calls).toEqual([['ana'], ['beto']])
  expect(seen.at(-1)).not.toBe(seen.at(-2))
})

it('leaves a folder’s files alone', () => {
  world.mode = 'local'
  render(tree())
  expect(screen.getByText('sin notas, null')).toBeInTheDocument()
  expect(filesOf).not.toHaveBeenCalled()
})
