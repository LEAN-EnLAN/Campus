import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Lock, Mail, User } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { CampusLogo } from '@/components/brand/campus-logo'
import { Backdrop, GlassFill } from '@/components/glass/glass'
import { Button } from '@/components/ui/button'
import { TextField } from '@/components/ui/field'
import {
  ACCOUNT_DELETED_MESSAGE,
  takeAccountDeleted,
} from '@/features/account/account-deleted-notice'
import { MetricsConsentCheckbox } from '@/features/account/metrics-consent-checkbox'
import { useAuth } from '@/features/auth/auth-context'
import { linkError } from '@/features/auth/auth-errors'
import { useDocumentTitle } from '@/lib/hooks/use-document-title'
import { useWorkspace } from '@/lib/runtime/workspace'

export const Route = createFileRoute('/login')({
  // `?modo=entrar`: whoever pressed "Entrar" already has an account.
  validateSearch: (search: Record<string, unknown>): { modo?: 'entrar' } =>
    search.modo === 'entrar' ? { modo: 'entrar' } : {},
  component: LoginScreen,
})

type Mode = 'signin' | 'signup' | 'reset' | 'new-password'

function LoginScreen() {
  const { signIn, signUp, session, loading, recovering, requestPasswordReset, updatePassword } =
    useAuth()
  const workspace = useWorkspace()
  useDocumentTitle('Entrar · Campus')
  const navigate = useNavigate()

  const { modo } = Route.useSearch()
  /** An email's link that had expired comes back here with only an error in the address. */
  const [expired] = useState(() => linkError(window.location))
  const [mode, setMode] = useState<Mode>(modo === 'entrar' || expired ? 'signin' : 'signup')
  const form = useRef<HTMLFormElement>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState(expired)
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  // Unticked by default: consent is something the student gives, not something
  // they have to find and take back.
  const [metricsConsent, setMetricsConsent] = useState(false)
  const [farewell, setFarewell] = useState<string | null>(null)

  // Arriving here right after "Borrar mi cuenta": say it worked, once.
  useEffect(() => {
    if (takeAccountDeleted()) setFarewell(ACCOUNT_DELETED_MESSAGE)
  }, [])

  useEffect(() => {
    if (recovering) setMode('new-password')
    else if (!loading && session && mode !== 'new-password') void navigate({ to: '/today' })
  }, [loading, session, navigate, recovering, mode])

  const emailError =
    email.trim() === ''
      ? 'Escribí tu email.'
      : !/^\S+@\S+\.\S+$/.test(email.trim())
        ? 'Revisá el email, no parece válido.'
        : null
  const passwordError =
    password.length < 6 ? 'La contraseña tiene que tener al menos 6 caracteres.' : null

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setNotice(null)
    setSubmitted(true)
    // Our own checks, in our own words. The form opts out of the browser's
    // (`noValidate`), whose text follows the browser language.
    const wrong =
      mode !== 'new-password' && emailError
        ? 'email'
        : mode !== 'reset' && passwordError
          ? 'password'
          : null
    if (wrong) {
      form.current?.querySelector<HTMLElement>(`input[type="${wrong}"]`)?.focus()
      return
    }
    setPending(true)

    if (mode === 'reset') {
      const result = await requestPasswordReset(email.trim())
      setPending(false)
      if (result.error) setError(result.error)
      else setNotice('Si existe una cuenta con ese email, te llega un enlace.')
      return
    }
    if (mode === 'new-password') {
      const result = await updatePassword(password)
      setPending(false)
      if (result.error) setError(result.error)
      else {
        setPassword('')
        setMode('signin')
        setNotice('Contraseña actualizada. Ya podés continuar.')
        void navigate({ to: '/today' })
      }
      return
    }

    const result =
      mode === 'signin'
        ? { ...(await signIn(email.trim(), password)), needsConfirmation: false }
        : await signUp(email.trim(), password, displayName.trim(), { metricsConsent })

    setPending(false)
    if (result.error) {
      setError(result.error)
      return
    }
    if (result.needsConfirmation) {
      // No session yet: navigating to /today would just bounce back here with no
      // explanation. Say what to do next and leave the form on "Entrar".
      setMode('signin')
      setPassword('')
      setNotice(
        `Te mandamos un email a ${email.trim()}. Confirmalo y después entrá con tu contraseña.`,
      )
      return
    }
    // Always /today. The protected layout decides whether this student still
    // needs onboarding — one rule, no race with the session effect above.
    void navigate({ to: '/today' })
  }

  const resetFeedback = () => {
    setError(null)
    setNotice(null)
    setSubmitted(false)
  }
  const messageClass = 'rounded-lg bg-fill px-3.5 py-3 text-sm text-ink'

  return (
    <main className="blue-onboarding">
      <Backdrop full />
      <div className="blue-onboarding-container">
        <header className="blue-onboarding-top">
          <CampusLogo wordmark />
          <Button type="button" variant="ghost" size="sm" onClick={workspace.change}>
            <ArrowLeft aria-hidden="true" /> Elegir otro espacio
          </Button>
        </header>

        {/* Choosing Campus Cloud was a choice, not a sentence: the way back to the
          picker (a local folder, another account) has to be on this screen. */}
        <div className="blue-onboarding-account">
          <h1 className="page-title">
            {mode === 'signup'
              ? 'Tu recorrido empieza acá.'
              : mode === 'reset'
                ? 'Recuperá tu cuenta.'
                : mode === 'new-password'
                  ? 'Elegí una contraseña nueva.'
                  : 'Hola de nuevo.'}
          </h1>

          {/* A new password is the only thing to do with a recovery link. */}
          {mode === 'new-password' ? null : (
            <div className="seg w-full" role="group" aria-label="Acción de cuenta">
              <button
                type="button"
                aria-pressed={mode === 'signup'}
                onClick={() => {
                  setMode('signup')
                  resetFeedback()
                }}
              >
                Crear cuenta
              </button>
              <button
                type="button"
                aria-pressed={mode === 'signin'}
                onClick={() => {
                  setMode('signin')
                  resetFeedback()
                }}
              >
                Iniciar sesión
              </button>
            </div>
          )}

          <form
            ref={form}
            onSubmit={handleSubmit}
            noValidate
            className="blue-onboarding-form-panel glass"
          >
            <GlassFill />
            {mode === 'signup' ? (
              <TextField
                label="¿Cómo te llamás?"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                autoComplete="given-name"
                placeholder="Camila"
                leadingIcon={<User aria-hidden="true" />}
              />
            ) : null}

            {mode !== 'new-password' && (
              <TextField
                label="Email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                error={submitted ? emailError : null}
                required
                leadingIcon={<Mail aria-hidden="true" />}
              />
            )}

            {mode !== 'reset' && (
              <TextField
                label="Contraseña"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                hint={mode === 'signup' ? 'Mínimo 6 caracteres.' : undefined}
                error={submitted ? passwordError : null}
                required
                leadingIcon={<Lock aria-hidden="true" />}
              />
            )}

            {mode === 'signin' ? (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="justify-self-start"
                onClick={() => {
                  setMode('reset')
                  resetFeedback()
                }}
              >
                Recuperar contraseña
              </Button>
            ) : mode === 'reset' ? (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="justify-self-start"
                onClick={() => {
                  setMode('signin')
                  resetFeedback()
                }}
              >
                Volver a iniciar sesión
              </Button>
            ) : null}

            {mode === 'signup' ? (
              <MetricsConsentCheckbox checked={metricsConsent} onChange={setMetricsConsent} />
            ) : null}

            {farewell ? (
              <p role="status" className={messageClass}>
                {farewell}
              </p>
            ) : null}

            {notice ? (
              <p role="status" className={messageClass}>
                {notice}
              </p>
            ) : null}

            {error ? (
              <p
                role="alert"
                className="bg-danger-soft text-danger rounded-lg px-3.5 py-3 text-sm"
                data-error="true"
              >
                {error}
              </p>
            ) : null}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={pending}
              trailingArrow={!pending}
              className="w-full"
            >
              {pending
                ? 'Un momento…'
                : mode === 'signup'
                  ? 'Crear cuenta'
                  : mode === 'reset'
                    ? 'Enviar enlace'
                    : mode === 'new-password'
                      ? 'Guardar contraseña'
                      : 'Entrar'}
            </Button>
          </form>

          <p className="text-ink-muted text-xs">Nunca te pedimos la clave de la autogestión.</p>
        </div>
      </div>
    </main>
  )
}
