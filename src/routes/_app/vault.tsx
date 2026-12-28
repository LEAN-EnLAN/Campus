import { createFileRoute, useBlocker, useNavigate } from '@tanstack/react-router'
import { useCallback, useRef } from 'react'

import { WorkspaceShell } from '@/components/workspace/workspace-shell'
import { lookWithin } from '@/features/learn/use-sources'
import { useFiles, useFilesPlace } from '@/lib/files/context'
import { useWorkspace } from '@/lib/runtime/workspace'

export const Route = createFileRoute('/_app/vault')({
  // `?note=<path>` is how the rest of the app (global search) asks the
  // workspace to open a note. Anything that is not a non-empty string is dropped.
  validateSearch: (search: Record<string, unknown>): { note?: string } =>
    typeof search.note === 'string' && search.note.length > 0 ? { note: search.note } : {},
  component: VaultScreen,
})

/**
 * The workspace route. Everything interesting lives in WorkspaceShell, over the files
 * CAPABILITY: whether they are in a folder or in an account is not asked here.
 */
function VaultScreen() {
  const files = useFiles()
  // Null in the demo: its notes are real ones, in memory, and nothing of them is kept.
  const vaultKey = useFilesPlace()
  const { vaultId } = useWorkspace()
  const { note } = Route.useSearch()
  const navigate = useNavigate()

  // Leaving /vault must not throw away what was typed a moment ago. The shell
  // lends the check; the router asks it before any navigation that leaves the
  // workspace (a `?note=` change stays inside it and needs no check).
  const settle = useRef<(() => Promise<boolean>) | null>(null)
  useBlocker({
    shouldBlockFn: async ({ current, next }) => {
      if (current.pathname === next.pathname) return false
      return !((await settle.current?.()) ?? true)
    },
    // The browser's own "leave this site?" prompt is handled by the guard.
    enableBeforeUnload: false,
  })

  const onGuard = useCallback((check: () => Promise<boolean>) => {
    settle.current = check
  }, [])
  const clearRequest = useCallback(() => {
    void navigate({ to: '/vault', search: {}, replace: true })
  }, [navigate])

  // Nobody is signed in: the layout is already on its way to the door.
  if (!files) return null

  return (
    <WorkspaceShell
      vaultKey={vaultKey}
      vaultId={vaultId}
      openRequest={note ?? null}
      onOpenRequestHandled={clearRequest}
      onGuard={onGuard}
      onStudy={(paths) => {
        lookWithin(paths)
        void navigate({ to: '/aprender' })
      }}
    />
  )
}
