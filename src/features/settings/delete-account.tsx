import { useNavigate } from '@tanstack/react-router'
import { UserX } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import { TextField } from '@/components/ui/field'
import { Modal, ModalFooter, ModalHeader } from '@/components/ui/modal'
import { rememberAccountDeleted } from '@/features/account/account-deleted-notice'
import { useDeleteAccount } from '@/features/account/queries'
import { useAuth } from '@/features/auth/auth-context'

import { SettingsRow } from './settings-ui'

/** The word the student types. Exact, upper case — a deliberate act, not a click. */
const DELETE_CONFIRMATION_WORD = 'BORRAR'

/** Ajustes → Cuenta → "Borrar mi cuenta". The downloads sit right above it. */
export function DeleteAccountRow() {
  const [open, setOpen] = useState(false)
  return (
    <SettingsRow label="Borrar mi cuenta">
      <Button variant="danger-outline" onClick={() => setOpen(true)}>
        Borrar mi cuenta
      </Button>
      <DeleteAccountDialog open={open} onClose={() => setOpen(false)} />
    </SettingsRow>
  )
}

export function DeleteAccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const titleId = useId()
  const [typed, setTyped] = useState('')
  const deleteAccount = useDeleteAccount()
  const { signOut } = useAuth()
  const navigate = useNavigate()

  const confirmed = typed === DELETE_CONFIRMATION_WORD
  const pending = deleteAccount.isPending

  function close() {
    if (pending) return
    setTyped('')
    deleteAccount.reset()
    onClose()
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!confirmed || pending) return
    try {
      await deleteAccount.mutateAsync()
    } catch {
      return // shown below; the account is still there
    }
    rememberAccountDeleted()
    try {
      // The user no longer exists; the server may refuse to end the session,
      // but the client drops it either way.
      await signOut()
    } catch {
      /* nothing left to protect */
    }
    void navigate({ to: '/login', replace: true })
  }

  return (
    <Modal open={open} onClose={close} labelledBy={titleId}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-4 sm:p-6">
        <ModalHeader
          titleId={titleId}
          title="¿Borrar tu cuenta?"
          icon={<UserX />}
          tone="danger"
        />
        <p className="text-ink-muted text-sm">
          Se borra todo lo que cargaste y no se puede deshacer. Antes podés{' '}
          <button
            type="button"
            className="text-accent-ink underline underline-offset-4"
            onClick={close}
          >
            descargarlo
          </button>
          .
        </p>
        <TextField
          label={`Escribí ${DELETE_CONFIRMATION_WORD} para confirmar`}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          disabled={pending}
        />
        {deleteAccount.isError ? (
          <p role="alert" className="text-danger text-sm font-medium">
            No pudimos borrar tu cuenta. Probá de nuevo.
          </p>
        ) : null}
        <ModalFooter>
          <Button variant="ghost" disabled={pending} onClick={close}>
            Cancelar
          </Button>
          <Button type="submit" variant="danger" disabled={!confirmed || pending}>
            {pending ? 'Borrando…' : 'Borrar mi cuenta'}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  )
}
