import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { vi } from 'vitest'

import { ToastProvider } from '@/components/toast'
import { EMPTY_STUDY, type StudyData } from '@/domain/study-data'
import { BackendProvider } from '@/lib/backends/context'
import type { CampusBackend } from '@/lib/backends/types'
import { WorkspaceProvider } from '@/lib/runtime/workspace'
import { ThemeProvider } from '@/lib/theme/theme-context'

/** The study document in memory: what a folder keeps in its own file. */
export function studyStore(initial: StudyData) {
  const store = { data: initial }
  return {
    store,
    backend: {
      kind: 'local',
      study: {
        get: async () => store.data,
        update: async (change: (now: StudyData) => StudyData) =>
          (store.data = change(store.data)),
      },
    } as unknown as CampusBackend,
  }
}

/** Somebody who already said how they study and has no plan going. */
const settled = () =>
  studyStore({ ...EMPTY_STUDY, preferences: { ...EMPTY_STUDY.preferences, ready: true } })
    .backend

/** Everything the app layout puts around Hoy. */
export function TodayProviders({
  children,
  backend,
}: {
  children: ReactNode
  backend?: CampusBackend
}) {
  const [mine] = useState(settled)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return (
    <QueryClientProvider client={client}>
      <BackendProvider backend={backend ?? mine}>
        <ThemeProvider>
          <WorkspaceProvider value={{ folder: null, change: vi.fn() }}>
            <ToastProvider>{children}</ToastProvider>
          </WorkspaceProvider>
        </ThemeProvider>
      </BackendProvider>
    </QueryClientProvider>
  )
}
