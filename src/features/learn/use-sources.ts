import { useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'

import { useFiles } from '@/lib/files/context'
import { vaultErrorMessage } from '@/lib/files/errors'
import { useWorkspace } from '@/lib/runtime/workspace'
import {
  searchSources,
  sourcesState,
  syncSources,
  type SourcesState,
} from '@/lib/sources/client'

import type { LookUp } from './answer'
import { findPassages } from './find-notes'

/** Which files or folders answers come from; none is all of them. Lasts as the window does. */
let within: readonly string[] = []
const listeners = new Set<() => void>()
export function lookWithin(next: readonly string[]) {
  within = next
  listeners.forEach((listener) => listener())
}

/** The chosen ones that are still there: a folder that was renamed leaves nothing to look in. */
const stillThere = (paths: readonly string[], state: SourcesState | null) =>
  !state || state.reading
    ? paths
    : paths.filter((path) =>
        state.files.some((file) => file.path === path || file.path.startsWith(`${path}/`)),
      )

/** The student's folder as something to ask. `lookUp` is null where there is no folder. */
export function useSources(active: boolean) {
  const { vaultId = null } = useWorkspace()
  const files = useFiles()
  const wanted = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => within,
    () => within,
  )
  const query = useQuery({
    queryKey: ['sources', vaultId],
    // The first time it reads what changed; after that, how far it is.
    queryFn: ({ client }) =>
      client.getQueryData(['sources', vaultId])
        ? sourcesState(vaultId!)
        : syncSources(vaultId!),
    enabled: active && vaultId !== null,
    refetchInterval: ({ state }) => (state.data?.reading ? 700 : false),
    // Coming back to the screen reads what changed meanwhile.
    gcTime: 0,
    retry: false,
  })
  const state = query.data ?? null
  const chosen = stillThere(wanted, state)
  const lookUp: LookUp | null = files
    ? async (question, most) =>
        (vaultId ? await searchSources(vaultId, question, { within: chosen, most }) : null) ??
        (await findPassages(files, question, most).catch((cause: unknown) => {
          throw new Error(vaultErrorMessage(cause))
        }))
    : null
  return { vaultId, state, within: chosen, lookUp }
}
