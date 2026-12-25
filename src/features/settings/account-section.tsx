import { Button } from '@/components/ui/button'
import { useAcademicPlan } from '@/features/academic/queries'
import { useAccountProfile, useSetMetricsConsent } from '@/features/account/queries'
import { useAuth } from '@/features/auth/auth-context'
import { useSignOut } from '@/features/auth/use-sign-out'
import { useBackend } from '@/lib/backends/context'
import { useRequiresAccount } from '@/lib/runtime/identity'
import { useWorkspace } from '@/lib/runtime/workspace'

import { DeleteAccountRow } from './delete-account'
import { LocalCopySection } from './local-copy-section'
import {
  SettingsError,
  SettingsFinePrint,
  SettingsGroup,
  SettingsRow,
  SettingsSwitch,
} from './settings-ui'
import { useDataExport } from './use-data-export'

/**
 * Ajustes → Cuenta (or "Tus datos", where there is no account): who is in, where
 * the data lives, how to take it away, and how to delete it. What Campus keeps
 * and sends is one closed line at the end.
 */
export function AccountSection() {
  const backend = useBackend()
  const requiresAccount = useRequiresAccount()
  const { folder, change } = useWorkspace()

  return (
    <>
      <SettingsGroup>
        {requiresAccount ? <Identity /> : null}
        <SettingsRow label={folder ? 'Carpeta' : 'Espacio'}>
          <p className="settings-value" title={folder?.path}>
            {folder ? folder.name : 'Campus Cloud'}
          </p>
          <Button variant="secondary" onClick={change} aria-label="Cambiar de espacio">
            Cambiar
          </Button>
        </SettingsRow>
        {backend.profile ? <Metrics /> : null}
      </SettingsGroup>

      <SettingsGroup>
        <Downloads />
        <LocalCopySection />
      </SettingsGroup>

      {backend.account ? (
        <SettingsGroup>
          <DeleteAccountRow />
        </SettingsGroup>
      ) : null}

      <SettingsFinePrint title="Privacidad">
        <p>
          {folder
            ? 'Todo queda en archivos de tu carpeta. Campus no los sube a ningún lado ni mide lo que hacés.'
            : 'Guardamos tu email, tu carrera y lo que cargás. Con las métricas prendidas contamos clics, nunca lo que escribís. No vendemos datos.'}
        </p>
        <p>
          Lo que un agente lee para contestarte va a Anthropic u OpenAI con tu cuenta. El
          dictado con Groq manda el audio a Groq. El clima se le pide a Open-Meteo, siempre para
          el centro de Rosario.
        </p>
        <p>Campus nunca te pide la clave de la autogestión.</p>
      </SettingsFinePrint>
    </>
  )
}

function Identity() {
  const { session } = useAuth()
  const signOut = useSignOut()
  return (
    <SettingsRow label="Sesión">
      <p className="settings-value">{session?.user.email || 'Sin email'}</p>
      <Button
        variant="secondary"
        disabled={signOut.pending}
        onClick={() => void signOut.signOut()}
      >
        {signOut.pending ? 'Cerrando sesión…' : 'Cerrar sesión'}
      </Button>
      {signOut.error ? <SettingsError>{signOut.error}</SettingsError> : null}
    </SettingsRow>
  )
}

function Metrics() {
  const profile = useAccountProfile()
  const setConsent = useSetMetricsConsent()
  return (
    <>
      <SettingsSwitch
        label="Contar mis clics"
        checked={profile.data?.metricsConsent ?? false}
        disabled={!profile.data || setConsent.isPending}
        onChange={(next) => setConsent.mutate(next)}
      />
      {setConsent.isError || profile.isError ? (
        <SettingsError>
          {setConsent.isError ? 'No se guardó. Probá de nuevo.' : 'No pudimos leer esto.'}
        </SettingsError>
      ) : null}
    </>
  )
}

function Downloads() {
  const { session } = useAuth()
  const { folder } = useWorkspace()
  const plan = useAcademicPlan()
  const { downloadJson, downloadCalendar, pending, error } = useDataExport()
  return (
    <SettingsRow label="Descargar">
      <Button
        variant="secondary"
        disabled={pending !== null}
        onClick={() =>
          void downloadJson(
            folder
              ? { workspace: 'local', folderName: folder.name }
              : { workspace: 'cloud', email: session?.user.email ?? null },
          )
        }
      >
        {pending === 'json' ? 'Preparando…' : 'Todo'}
      </Button>
      <Button
        variant="secondary"
        disabled={pending !== null}
        onClick={() =>
          void downloadCalendar((item) =>
            item.curriculumSubjectId
              ? (plan.subjectById.get(item.curriculumSubjectId)?.name ?? null)
              : null,
          )
        }
      >
        {pending === 'ics' ? 'Preparando…' : 'Fechas para el calendario'}
      </Button>
      {error ? <SettingsError>{error}</SettingsError> : null}
    </SettingsRow>
  )
}
