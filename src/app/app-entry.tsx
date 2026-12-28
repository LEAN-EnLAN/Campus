/**
 * The real app. Loaded by `main.tsx` ONLY when the build is configured: importing
 * this pulls in `src/lib/supabase.ts`, which throws without its env values.
 */
import { createRouter, RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { TelemetryBridge } from '@/features/account/telemetry-bridge'
import { AuthProvider } from '@/features/auth/auth-context'
import { WorkspaceQueryProvider } from '@/features/auth/workspace-query-provider'
import { DemoBanner } from '@/features/demo/demo-banner'
import { LocalCopyPrompt } from '@/features/settings/local-copy-section'
import { canTransition } from '@/lib/motion/morph'
import { RuntimeProvider } from '@/lib/runtime/context'
import { ThemeProvider } from '@/lib/theme/theme-context'

import { AccountFiles } from './account-files'
import { AppBoundary, ErrorScreen, NotFoundScreen } from './error-screen'
import { LocalCopySync } from './local-copy-sync'
import { resolveRuntimeCapabilities } from './runtime-capabilities'
import { StartupOrLanding } from './startup-or-landing'

import { routeTree } from '../routeTree.gen'

const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  scrollRestoration: true,
  // One screen gives way to the next (styles/motion.css); not for whoever asked for stillness.
  defaultViewTransition: canTransition(),
  // Per screen, so the one that fails leaves the dock and the rest of the app in place.
  defaultErrorComponent: ErrorScreen,
  defaultNotFoundComponent: NotFoundScreen,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

// Built once, outside render: RuntimeProvider re-resolves whenever this
// identity changes, and a fresh object every render would re-resolve forever.
const capabilities = resolveRuntimeCapabilities()

/**
 * Cache lifetime belongs to WorkspaceQueryProvider below the runtime. Point the
 * router at Hoy because the next workspace may not have the previous screen.
 */
function leftWorkspace() {
  void router.navigate({ to: '/today', replace: true })
}

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('No se encontró el elemento #root')

createRoot(rootElement).render(
  <StrictMode>
    {/* Outermost: the palette applies to the startup picker and to every error
        state too, not only to screens that made it past the router. */}
    <ThemeProvider>
      <AppBoundary>
        <AuthProvider>
          {/* The composition root. RuntimeProvider decides local or cloud once,
              renders the picker until it can, and hands the resolved backend to
              BackendProvider — so both modes reach the SAME router below. */}
          <RuntimeProvider
            capabilities={capabilities}
            fallback={() => <StartupOrLanding />}
            onWorkspaceClosed={leftWorkspace}
          >
            <AccountFiles>
              <WorkspaceQueryProvider>
                <TelemetryBridge />
                <LocalCopySync capabilities={capabilities}>
                  {/* Above the router: both notices belong to every screen. */}
                  <DemoBanner toSignUp={() => router.navigate({ to: '/login' })} />
                  <LocalCopyPrompt />
                  <RouterProvider router={router} />
                </LocalCopySync>
              </WorkspaceQueryProvider>
            </AccountFiles>
          </RuntimeProvider>
        </AuthProvider>
      </AppBoundary>
    </ThemeProvider>
  </StrictMode>,
)
