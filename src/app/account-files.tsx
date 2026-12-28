import { useMemo, type ReactNode } from 'react'

import { useAuth } from '@/features/auth/auth-context'
import { FilesProvider } from '@/lib/files/context'
import { useRuntime } from '@/lib/runtime/context'

/**
 * The notebook of whoever is signed in. One object per student: the index of the notes
 * hangs from it, so the next one to sign in on this computer starts from their own.
 */
export function AccountFiles({ children }: { children: ReactNode }) {
  const { state } = useRuntime()
  const { userId } = useAuth()
  const filesOf =
    state.status === 'ready' && state.runtime.mode === 'cloud' ? state.runtime.filesOf : null
  const access = useMemo(() => (filesOf && userId ? filesOf(userId) : null), [filesOf, userId])
  if (!filesOf) return children
  return (
    <FilesProvider access={access} place={userId && `cuenta:${userId}`}>
      {children}
    </FilesProvider>
  )
}
