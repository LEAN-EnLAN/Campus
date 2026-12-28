import { useQuery } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { FilesProvider, useFiles } from '@/lib/files/context'
import { RequiresAccountProvider } from '@/lib/runtime/identity'
import { VaultError } from '@/lib/vault/errors'

import { FakeDisk } from '../../../tests/support/fake-disk'

import { WorkspaceQueryProvider } from './workspace-query-provider'

vi.mock('./auth-context', () => ({ useAuth: () => ({ userId: null }) }))

/** Another program, or another tab, changed the folder while this window was behind. */

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

function List() {
  const files = useFiles()!
  const { data } = useQuery({
    queryKey: ['vault', 'list'],
    queryFn: async () => (await files.listDir('')).map((e) => e.name).join(' '),
  })
  return <p data-testid="list">{data}</p>
}

const settle = (ms = 50) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
const back = async () => {
  window.dispatchEvent(new Event('focus'))
  await settle()
}

it('looks again when the student comes back, and keeps what it had if the folder does not answer', async () => {
  const disk = new FakeDisk()
  disk.put('a.md', 'A')
  const files = disk.access()
  render(
    <RequiresAccountProvider value={false}>
      <FilesProvider access={files}>
        <WorkspaceQueryProvider>
          <List />
        </WorkspaceQueryProvider>
      </FilesProvider>
    </RequiresAccountProvider>,
  )
  await settle()
  const list = screen.getByTestId('list')
  expect(list).toHaveTextContent(/^a\.md$/)

  disk.externalWrite('b.md', 'B')
  await settle(5_000)
  expect(list).toHaveTextContent(/^a\.md$/)
  await back()
  expect(list).toHaveTextContent('a.md b.md')

  disk.externalDelete('a.md')
  files.stat = async () => Promise.reject(new VaultError('unavailable'))
  await settle(2_000)
  await back()
  expect(list).toHaveTextContent('a.md b.md')
})
