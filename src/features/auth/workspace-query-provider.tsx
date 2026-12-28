import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'

import { useFiles } from '@/lib/files/context'
import { onReturn } from '@/lib/files/on-return'
import { queryKeys } from '@/lib/query-keys'
import { useRequiresAccount } from '@/lib/runtime/identity'

import { useAuth } from './auth-context'

/** Mount inside the runtime so closing a workspace also retires its cache. */
export function WorkspaceQueryProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth()
  const requiresAccount = useRequiresAccount()
  return (
    <QueryScope key={requiresAccount ? `cloud:${userId ?? 'signed-out'}` : 'local'}>
      {children}
    </QueryScope>
  )
}

/** What comes from the folder's files, and so what another window or program can change. */
const FROM_THE_FOLDER = [
  ['vault'],
  ['recordings'],
  queryKeys.academicContext,
  queryKeys.subjectStates,
  queryKeys.manualSubjects,
  queryKeys.academicItems,
  queryKeys.resources,
  queryKeys.study,
]

function QueryScope({ children }: { children: ReactNode }) {
  const files = useFiles()
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
        },
      }),
  )
  useEffect(() => () => client.clear(), [client])

  // A folder has no server to tell this window that it changed. The programs of this
  // computer (agents, voices) are not asked again: that is not a file.
  useEffect(() => {
    if (!files) return
    return onReturn(() => {
      void (async () => {
        // If the folder does not answer, what is on the screen is better than an error.
        await files.stat('.campus')
        // A change on its way refreshes when it lands; asking now would show it undone.
        if (client.isMutating() > 0) return
        for (const queryKey of FROM_THE_FOLDER) void client.invalidateQueries({ queryKey })
      })().catch(() => undefined)
    })
  }, [files, client])

  // Remount observers too: their query functions and mutation callbacks capture
  // this identity's client. Late completions can only reach the retired cache.
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}
