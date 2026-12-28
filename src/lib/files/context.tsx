import { createContext, use, useMemo, type ReactNode } from 'react'

import type {
  LoadedNote,
  TrashedEntry,
  VaultAccess,
  VaultEntry,
  VaultStat,
} from '@/lib/vault/vault-access'

/**
 * The files capability, as presentation is allowed to see it.
 *
 * Screens may not import `@/lib/vault` — that boundary is a test, not a
 * convention (`tests/unit/runtime-boundary.test.ts`). But the workspace is
 * ABOUT files, so it needs a seam: this module re-exports the vault types under
 * a capability the composition root wires once.
 *
 *     a folder    ──► RuntimeProvider ──► the folder, over HTTP
 *     an account  ──► AccountFiles    ──► that student's notebook, in Postgres
 *     the demo    ──► RuntimeProvider ──► this tab's memory
 *
 * `null` only while nobody is signed in: there is no screen to show then either.
 */

export type { LoadedNote, TrashedEntry, VaultEntry, VaultStat }
export type FilesAccess = VaultAccess

interface FilesValue {
  access: FilesAccess | null
  place: string | null
}

const FilesContext = createContext<FilesValue>({ access: null, place: null })

export function FilesProvider({
  access,
  place = null,
  children,
}: {
  access: FilesAccess | null
  place?: string | null
  children: ReactNode
}) {
  const value = useMemo(() => ({ access, place }), [access, place])
  return <FilesContext value={value}>{children}</FilesContext>
}

export function useFiles(): FilesAccess | null {
  return use(FilesContext).access
}

/**
 * WHOSE files these are, as a stable name for what this device remembers about them
 * (open tabs, text that was not saved, the last lesson). Null where nothing is kept, as
 * in the demo.
 */
export function useFilesPlace(): string | null {
  return use(FilesContext).place
}
