import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { vi } from 'vitest'

import { ToastProvider } from '@/components/toast'
import type { StudyData } from '@/domain/study-data'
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

/** A workspace that cannot keep a study plan, like Cloud today. */
const WITHOUT_STUDY = { kind: 'cloud' } as unknown as CampusBackend

/** Everything the app layout puts around Hoy. */
export function TodayProviders({
  children,
  backend = WITHOUT_STUDY,
}: {
  children: ReactNode
  backend?: CampusBackend
}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return (
    <QueryClientProvider client={client}>
      <BackendProvider backend={backend}>
        <ThemeProvider>
          <WorkspaceProvider value={{ folder: null, change: vi.fn() }}>
            <ToastProvider>{children}</ToastProvider>
          </WorkspaceProvider>
        </ThemeProvider>
      </BackendProvider>
    </QueryClientProvider>
  )
}
