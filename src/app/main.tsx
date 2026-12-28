import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

import '@/styles/globals.css'

import { demoRequested } from '@/lib/demo/session'
import { isVaultAvailable } from '@/lib/runtime/build-flags'

import { installWindowChrome } from './window-chrome'
import { missingSupabaseConfig } from './config-check'
import { ConfigError } from './config-error'
import { FailedPage } from './error-screen'
import { watchLoadErrors } from './load-errors'

/**
 * Entry point. Decides, before anything reaches Supabase, whether the build can
 * run at all. A missing config renders a readable screen; otherwise the app
 * loads as before.
 *
 * Two things need no cloud, so a build without the values still runs them: the
 * demo, and Campus on your own computer. Only a hosted build — where the cloud is
 * the one way in — gets the config error.
 */
installWindowChrome()
watchLoadErrors()

function show(screen: ReactNode) {
  const rootElement = document.getElementById('root')
  if (!rootElement) throw new Error('No se encontró el elemento #root')
  createRoot(rootElement).render(<StrictMode>{screen}</StrictMode>)
}

const missing = missingSupabaseConfig(import.meta.env)

if (missing.length > 0 && !isVaultAvailable(import.meta.env) && !demoRequested()) {
  show(<ConfigError missing={missing} />)
} else {
  // The server can go between this file and the next: say it, instead of a blank page.
  import('./app-entry').catch((error: unknown) => show(<FailedPage error={error} />))
}
