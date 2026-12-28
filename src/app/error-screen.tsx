import { Link, useMatch, useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { Component, useEffect, useState, type ReactNode } from 'react'

import { EmptyState } from '@/components/empty-state'
import { Backdrop } from '@/components/glass/glass'
import { Button, buttonVariants } from '@/components/ui/button'

import { campusAnswers, firstReloadFor, isLoadError, loadAgain } from './load-errors'

/** A screen with nothing around it: no dock, no rail. */
function WholePage({ children }: { children: ReactNode }) {
  return (
    <div className="campus-blue min-h-dvh">
      <Backdrop full />
      <main className="relative mx-auto grid min-h-dvh max-w-lg content-center px-4 py-10">
        {children}
      </main>
    </div>
  )
}

/** The same, inside the app: everything around it still works. */
function InFrame({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-lg px-4 py-10">{children}</div>
}

/** Inside the app's frame, or instead of it when the frame is what failed. */
function Place({ children }: { children: ReactNode }) {
  const inside = useMatch({ strict: false, select: (match): string => String(match.routeId) })
  return inside.startsWith('/_app/') ? (
    <InFrame>{children}</InFrame>
  ) : (
    <WholePage>{children}</WholePage>
  )
}

/** What failed, and the way to try again. `again` is for mistakes a reload does not need. */
function Failure({ error, again }: { error: unknown; again?: () => void }) {
  const [silent, setSilent] = useState(false)
  const [trying, setTrying] = useState(false)
  const unloaded = isLoadError(error)

  // A newer Campus replaced the files of this page: loading it again is the whole cure.
  useEffect(() => {
    if (!unloaded) return
    let gone = false
    void campusAnswers().then((answers) => {
      if (gone) return
      if (!answers) setSilent(true)
      else if (firstReloadFor(error)) void loadAgain()
    })
    return () => {
      gone = true
    }
  }, [unloaded, error])

  async function retry() {
    if (again && !unloaded) return again()
    setTrying(true)
    if (await campusAnswers()) return loadAgain()
    setSilent(true)
    setTrying(false)
  }

  return (
    <div role="alert">
      <EmptyState
        illustration="gentle-error"
        title={silent ? 'Campus no está respondiendo' : 'No pudimos abrir esta pantalla'}
        action={
          <Button variant="primary" disabled={trying} onClick={() => void retry()}>
            Reintentar
          </Button>
        }
      />
    </div>
  )
}

/** Any screen that breaks or does not load. The dock stays, so there is a way out. */
export function ErrorScreen({ error, reset }: ErrorComponentProps) {
  const router = useRouter()
  return (
    <Place>
      <Failure
        error={error}
        again={() => {
          reset()
          void router.invalidate()
        }}
      />
    </Place>
  )
}

/** For what breaks outside the router, where there is no frame to keep. */
export function FailedPage({ error }: { error: unknown }) {
  return (
    <WholePage>
      <Failure error={error} />
    </WholePage>
  )
}

export class AppBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  override state: { error: unknown } = { error: null }

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error('unknown') }
  }

  override render() {
    return this.state.error ? <FailedPage error={this.state.error} /> : this.props.children
  }
}

export function NotFoundScreen() {
  return (
    <Place>
      <EmptyState
        illustration="page-not-found"
        title="No encontramos esta página"
        action={
          <Link to="/today" className={buttonVariants({ variant: 'primary' })}>
            Ir a Hoy
          </Link>
        }
      />
    </Place>
  )
}
