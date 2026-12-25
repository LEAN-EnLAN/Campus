import { createFileRoute, Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'

import { AcademicShell } from '@/components/academic-shell'
import type { AccountIdentity } from '@/components/account-menu'
import {
  QuickCapture,
  type QuickCaptureInitialValues,
  type QuickCaptureValues,
} from '@/components/quick-capture'
import { APP_KEYS, NAV, titleForPath } from '@/components/nav-model'
import { ToastProvider, useToast } from '@/components/toast'
import { FeedbackDialog } from '@/features/account/feedback-dialog'
import { AssistantPanel } from '@/features/assistant/assistant-panel'
import { feedbackAvailable } from '@/features/account/feedback-channel'
import { useAgents } from '@/features/study/use-agents'
import { SearchPalette } from '@/features/search/search-palette'
import { InstallOfferBanner } from '@/features/install/install-offer-banner'
import { parseCapture } from '@/domain/capture-intake'
import { localDay } from '@/domain/search'
import { combineDue, parseDateInput, parseTimeInput } from '@/features/items/date-input'
import { useAcademicPlan } from '@/features/academic/queries'
import { useRequiresAccount } from '@/lib/runtime/identity'
import { useBackend } from '@/lib/backends/context'
import { useAuth } from '@/features/auth/auth-context'
import { useSignOut } from '@/features/auth/use-sign-out'
import { useWorkspace } from '@/lib/runtime/workspace'
import { useDocumentTitle } from '@/lib/hooks/use-document-title'
import { useAcademicItems, useCreateAcademicItem, useResources } from '@/features/items/queries'

export const Route = createFileRoute('/_app')({
  component: AppLayout,
})

/**
 * The protected shell.
 *
 * Auth-gating happens here once, not in every screen. Quick capture and search
 * live at this level so CAP-CAPTURE-001 ("from any screen") is structural rather
 * than repeated per route.
 */
function AppLayout() {
  return (
    <ToastProvider>
      <AppFrame />
    </ToastProvider>
  )
}

/** `/courses/<id>` → `<id>`; anywhere else, nothing. */
function courseIdOf(pathname: string): string | null {
  return /^\/courses\/([^/]+)/.exec(pathname)?.[1] ?? null
}

function AppFrame() {
  const toast = useToast()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const { session, loading } = useAuth()
  // LOCAL mode has no account and never will. Gating on a Supabase session
  // here sent those students to a login screen they cannot satisfy.
  const requiresAccount = useRequiresAccount()
  const navigate = useNavigate()
  const workspace = useWorkspace()
  const signOut = useSignOut()

  const [captureOpen, setCaptureOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [assistantOpen, setAssistantOpen] = useState(false)
  // A date the assistant proposed: Quick capture opens on it, nothing is saved yet.
  const [capturePrefill, setCapturePrefill] = useState<QuickCaptureInitialValues | null>(null)
  const backend = useBackend()
  const agents = useAgents()
  // Where Claude Code or Codex answer, there is one conversation and it is on Hoy.
  const ownAgent = workspace.vaultId !== undefined && agents.agent !== null
  const openAssistant = useCallback(() => {
    if (!ownAgent) return setAssistantOpen(true)
    void Promise.resolve(navigate({ to: '/today' })).then(() =>
      document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(),
    )
  }, [ownAgent, navigate])

  const plan = useAcademicPlan()
  const courseId = courseIdOf(pathname)
  useDocumentTitle(
    titleForPath(pathname, courseId ? (plan.subjectById.get(courseId)?.name ?? null) : null),
  )
  const itemsQuery = useAcademicItems()
  const resourcesQuery = useResources()
  const createItem = useCreateAcademicItem()

  useEffect(() => {
    if (requiresAccount && !loading && !session) void navigate({ to: '/login' })
  }, [requiresAccount, loading, session, navigate])

  // A student with no academic context has nothing to look at here. Routing that
  // decision at the layout — rather than at the screen that happened to send them —
  // means it holds no matter how they arrived: signup, a bookmark, or a reload.
  useEffect(() => {
    if (requiresAccount && (loading || !session)) return
    // Three guards, each for a different way this went wrong before:
    //   contextSettled — mid-refetch the query still reads null, which would bounce
    //                    a student who had just finished onboarding;
    //   contextError   — a failed fetch is NOT "no carrera". Redirecting on it sends a
    //                    returning student back through the wizard, where re-running
    //                    onboarding would deactivate the context they already had;
    //   hasContext     — the actual condition we care about.
    if (!plan.contextSettled || plan.contextError || plan.hasContext) return
    // The workspace works BEFORE a carrera is chosen: notes need a folder, not
    // a plan. Bouncing /vault through onboarding would tell a student their
    // own files are gated behind picking a university.
    if (window.location.pathname.startsWith('/vault')) return
    // With a study plan on this device the first thing is studying: the carrera is
    // chosen from Carrera, whenever the student wants its correlativas.
    if (backend.study) return
    void navigate({ to: '/onboarding' })
  }, [
    backend.study,
    loading,
    session,
    plan.contextSettled,
    plan.contextError,
    plan.hasContext,
    navigate,
  ])

  // Search uses the familiar command palette shortcut; capture has its own.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(true)
        return
      }
      const section = APP_KEYS && event.metaKey ? NAV[Number(event.key) - 1] : undefined
      if (section) {
        event.preventDefault()
        void navigate({ to: section.to })
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') {
        event.preventDefault()
        openAssistant()
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'n' && !typing) {
        event.preventDefault()
        setCaptureOpen(true)
        return
      }
      if (event.key === '/' && !typing && !captureOpen) {
        event.preventDefault()
        setSearchOpen(true)
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [captureOpen, openAssistant, navigate])

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center px-6">
        <p className="text-ink-muted text-sm">Cargando tu cursada…</p>
      </div>
    )
  }

  if (requiresAccount && !session) return null

  async function handleCapture(values: QuickCaptureValues) {
    // The dialog stays open and `createItem.error` is what the student reads; catching
    // here just keeps a failed save from surfacing as an unhandled rejection.
    try {
      await createItem.mutateAsync({
        title: values.title,
        kind: values.kind,
        curriculumSubjectId: values.curriculumSubjectId,
        dueAt: values.dueAt,
      })
      // "Guardado: …" comes from the mutation itself, wherever an item is created.
      setCaptureOpen(false)
      setCapturePrefill(null)
    } catch {
      /* surfaced through createItem.error */
    }
  }

  /** Agregar, opened on what was typed in the search box. */
  function captureText(text: string) {
    if (text) {
      const heard = parseCapture(text, localDay(new Date().toISOString()), plan.views)
      const day = heard.day?.split('-').reverse().join('/') ?? ''
      setCapturePrefill({
        title: heard.title || text,
        kind: heard.kind,
        curriculumSubjectId: heard.subject?.id ?? null,
        dueAt: combineDue(parseDateInput(day), parseTimeInput(heard.time ?? '')),
      })
    }
    setCaptureOpen(true)
  }

  // Same reading as Settings: a folder means Local (no account), otherwise Cloud.
  const identity: AccountIdentity = workspace.folder
    ? { kind: 'local', folderName: workspace.folder.name }
    : { kind: 'cloud', email: session?.user.email ?? null }

  async function handleSignOut() {
    const error = await signOut.signOut()
    if (error) toast.show({ message: error })
  }

  return (
    <>
      <AcademicShell
        account={{
          identity,
          onChangeWorkspace: workspace.change,
          onFeedback: feedbackAvailable(backend) ? () => setFeedbackOpen(true) : undefined,
          onSignOut: requiresAccount && session ? () => void handleSignOut() : undefined,
          signingOut: signOut.pending,
        }}
        onQuickCapture={() => setCaptureOpen(true)}
        onSearch={() => setSearchOpen(true)}
        onAssistant={openAssistant}
      >
        {/* On Hoy only, the screen a visit starts on; from the second visit on,
            when the browser can install. See install-offer.ts. */}
        {pathname === '/today' ? <InstallOfferBanner /> : null}
        <Outlet />
      </AcademicShell>

      <QuickCapture
        open={captureOpen}
        onOpenChange={(open) => {
          setCaptureOpen(open)
          if (!open) setCapturePrefill(null)
        }}
        initialValues={capturePrefill}
        subjects={plan.views}
        items={itemsQuery.data ?? []}
        // Opened from a course, the dialog stays about that course.
        defaultSubjectId={courseIdOf(pathname)}
        onSubmit={handleCapture}
        isPending={createItem.isPending}
        error={createItem.error ? (createItem.error as Error).message : null}
      />

      <AssistantPanel
        open={assistantOpen}
        onOpenChange={setAssistantOpen}
        onProposeItem={(proposal) => {
          setAssistantOpen(false)
          setCapturePrefill({
            title: proposal.title,
            kind: proposal.kind,
            curriculumSubjectId: proposal.curriculumSubjectId,
            dueAt: proposal.dueAt,
          })
          setCaptureOpen(true)
        }}
      />

      <FeedbackDialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />

      <SearchPalette
        open={searchOpen}
        onOpenChange={setSearchOpen}
        subjects={plan.views}
        items={itemsQuery.data ?? []}
        resources={resourcesQuery.data ?? []}
        prerequisitesKnown={plan.prerequisitesKnown}
        onCapture={captureText}
        onAsk={
          ownAgent
            ? (pregunta) => void navigate({ to: '/today', search: { pregunta } })
            : undefined
        }
      />
    </>
  )
}
