import {
  createFileRoute,
  Outlet,
  useNavigate,
  useRouter,
  useRouterState,
} from '@tanstack/react-router'
import { Suspense, lazy, useCallback, useEffect, useState } from 'react'

import { AcademicShell } from '@/components/academic-shell'
import type { AccountIdentity } from '@/components/account-menu'
import {
  QuickCapture,
  type QuickCaptureInitialValues,
  type QuickCaptureValues,
} from '@/components/quick-capture'
import { APP_KEYS, NAV, titleForPath } from '@/components/nav-model'
import { ToastProvider, useToast } from '@/components/toast'
import { closeTopLayer, isCovered, useAnyLayer } from '@/components/ui/layers'
import { FeedbackDialog } from '@/features/account/feedback-dialog'
import { askAssistant, useAsked } from '@/features/assistant/ask'
import { AssistantPanel } from '@/features/assistant/assistant-panel'
import { useAssistantSettings } from '@/features/assistant/storage'
import { feedbackAvailable } from '@/features/account/feedback-channel'
import { BlockWatch, useBlockMark } from '@/features/study/block-watch'
import { useAgents } from '@/features/study/use-agents'
import { SearchPalette } from '@/features/search/search-palette'
import { InstallOfferBanner } from '@/features/install/install-offer-banner'
import { heardItem } from '@/features/items/heard-item'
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
/** What they answered to "¿Cómo te llamás?". The session carries it as anything at all. */
function givenName(metadata: Record<string, unknown> | undefined): string | null {
  const name = metadata?.['display_name']
  return typeof name === 'string' ? name : null
}

function courseIdOf(pathname: string): string | null {
  return /^\/courses\/([^/]+)/.exec(pathname)?.[1] ?? null
}

const TalkNotice = lazy(() =>
  import('@/features/learn/talk-notice').then(
    (m) => ({ default: m.TalkNotice }),
    // A notice that does not load is not worth the whole app.
    () => ({ default: () => null }),
  ),
)

/**
 * Back, with a dialog open, closes the dialog and the page under it stays. It is only
 * listening while there is one.
 */
function BackClosesDialogs() {
  const { history } = useRouter()
  const covered = useAnyLayer()
  useEffect(() => {
    if (!covered) return
    return history.block({
      enableBeforeUnload: false,
      blockerFn: ({ action }) => {
        if (action === 'PUSH' || action === 'REPLACE') return false
        // Any other jump takes the page with it, and the dialog leaves too.
        return closeTopLayer() && action === 'BACK'
      },
    })
  }, [covered, history])
  return null
}

/**
 * A change of screen whose animation the browser skipped (the window was resized, or
 * hidden) did change the screen: it is not an error. The router leaves that promise loose.
 */
function hushSkippedTransition(event: PromiseRejectionEvent) {
  const reason: unknown = event.reason
  if (
    reason instanceof DOMException &&
    /view transition|transition was (skipped|aborted)/i.test(reason.message)
  )
    event.preventDefault()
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
  /** What was asked on Hoy, when who answers does it in the panel. */
  const [asked, setAsked] = useState<{ text: string } | null>(null)
  useAsked((text) => {
    setAsked({ text })
    setAssistantOpen(true)
  })
  // A date the assistant proposed: Quick capture opens on it, nothing is saved yet.
  const [capturePrefill, setCapturePrefill] = useState<QuickCaptureInitialValues | null>(null)
  const backend = useBackend()
  const agents = useAgents()
  const byKey = useAssistantSettings() !== null
  // Where Claude Code or Codex answer, there is one conversation and it is on Hoy.
  const ownAgent = workspace.vaultId !== undefined && agents.agent !== null
  // The search box and the agent give way to each other. Any other dialog is somebody
  // halfway through something: nothing opens over it, and the page under it stays.
  const giveWay = useCallback(() => {
    if (!searchOpen && !assistantOpen && isCovered()) return false
    setSearchOpen(false)
    setAssistantOpen(false)
    return true
  }, [searchOpen, assistantOpen])
  const openSearch = useCallback(() => {
    if (giveWay()) setSearchOpen(true)
  }, [giveWay])
  const openCapture = useCallback(() => {
    if (giveWay()) setCaptureOpen(true)
  }, [giveWay])
  const openAssistant = useCallback(() => {
    if (!giveWay()) return
    if (!ownAgent) return setAssistantOpen(true)
    void Promise.resolve(navigate({ to: '/today' })).then(() =>
      document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(),
    )
  }, [giveWay, ownAgent, navigate])

  // Ajustes opens from the dock with no neighbour to hover first: have it ready.
  const router = useRouter()
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void router.preloadRoute({ to: '/settings' }).catch(() => {})
    }, 1500)
    return () => window.clearTimeout(timer)
  }, [router])

  useEffect(() => {
    window.addEventListener('unhandledrejection', hushSkippedTransition)
    return () => window.removeEventListener('unhandledrejection', hushSkippedTransition)
  }, [])

  const plan = useAcademicPlan()
  const courseId = courseIdOf(pathname)
  useDocumentTitle(
    titleForPath(pathname, courseId ? (plan.subjectById.get(courseId)?.name ?? null) : null),
  )
  const blockMark = useBlockMark()
  const itemsQuery = useAcademicItems()
  const resourcesQuery = useResources()
  const createItem = useCreateAcademicItem()

  useEffect(() => {
    if (requiresAccount && !loading && !session)
      void navigate({ to: '/login', search: { modo: 'entrar' } })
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
    // On a computer of their own the first thing is studying: the carrera is chosen from
    // Carrera, whenever the student wants its correlativas.
    if (!requiresAccount) return
    void navigate({ to: '/onboarding' })
  }, [
    requiresAccount,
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
      // Whoever has the focus had a use for it: ⌘K over words of a note is a link.
      if (event.defaultPrevented) return
      const target = event.target as HTMLElement | null
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        openSearch()
        return
      }
      const section = APP_KEYS && event.metaKey ? NAV[Number(event.key) - 1] : undefined
      if (section) {
        event.preventDefault()
        if (giveWay()) void navigate({ to: section.to })
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') {
        event.preventDefault()
        openAssistant()
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'n' && !typing) {
        event.preventDefault()
        openCapture()
        return
      }
      if (event.key === '/' && !typing) {
        event.preventDefault()
        openSearch()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [giveWay, openSearch, openCapture, openAssistant, navigate])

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
      const { heard, values } = heardItem(text, new Date(), plan.views)
      setCapturePrefill({ ...values, kind: heard.kind })
    }
    setCaptureOpen(true)
  }

  // Same reading as Settings: a folder means Local (no account), otherwise Cloud.
  const identity: AccountIdentity = workspace.folder
    ? { kind: 'local', folderName: workspace.folder.name }
    : {
        kind: 'cloud',
        email: session?.user.email ?? null,
        name: givenName(session?.user.user_metadata),
      }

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
        onQuickCapture={openCapture}
        onSearch={openSearch}
        onAssistant={openAssistant}
        todayMark={blockMark}
      >
        <BackClosesDialogs />
        <BlockWatch />
        {/* On Hoy only, the screen a visit starts on; from the second visit on,
            when the browser can install. See install-offer.ts. */}
        {pathname === '/today' ? <InstallOfferBanner /> : null}
        <Outlet />
        <Suspense>
          <TalkNotice />
        </Suspense>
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
        asked={asked}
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
        onAssistant={openAssistant}
        hasAccount={requiresAccount || Boolean(backend.account)}
        onAsk={
          ownAgent
            ? (pregunta) => void navigate({ to: '/today', search: { pregunta } })
            : byKey
              ? askAssistant
              : undefined
        }
      />
    </>
  )
}
