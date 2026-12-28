import { useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { useToast } from '@/components/toast'
import { vaultKeys } from '@/features/vault/queries'
import { useFiles } from '@/lib/files/context'
import { vaultErrorCode, vaultErrorMessage } from '@/lib/files/errors'
import { ensureSessionIndex, sessionFor } from '@/lib/knowledge/session-index'

const MAX_SUFFIX = 50
/** A name any folder takes. */
export const fileSafe = (name: string) =>
  // By characters: half an emoji is not a name.
  [
    ...name
      .replace(/[\\/:*?"<>|¿¡[\]#^]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  ]
    .slice(0, 80)
    .join('')
    .replace(/^[. ]+|[. ]+$/g, '') || 'Clase'

/** What is a note already, so that coming back to it does not make another. */
const kept = new Map<string, string>()

/**
 * Keep something as a new note, beside the others. `save` is null without a folder.
 * `what` tells one thing from the next: an answer with one more question is another.
 */
export function useSaveNote(what: string) {
  const files = useFiles()
  const client = useQueryClient()
  const navigate = useNavigate()
  const toast = useToast()
  const [saving, setSaving] = useState(false)
  const [, setLooked] = useState(0)

  // Deleted since: it can be saved again.
  const path = kept.get(what)
  useEffect(() => {
    if (!files || !path) return
    let left = false
    files.stat(path).then(
      (there) => {
        if (there || kept.get(what) !== path) return
        kept.delete(what)
        if (!left) setLooked((n) => n + 1)
      },
      () => undefined,
    )
    return () => {
      left = true
    }
  }, [files, path, what])

  async function save(title: string, write: () => Promise<string>) {
    if (!files || saving || kept.has(what)) return
    setSaving(true)
    try {
      const body = await write()
      const base = `Notas/${fileSafe(title)}`
      let path = `${base}.md`
      for (let attempt = 2; ; attempt++) {
        try {
          // `null`: "this is new". A note that is there is never written over.
          await files.writeNote(path, body, null)
          break
        } catch (cause) {
          if (vaultErrorCode(cause) !== 'already_exists' || attempt > MAX_SUFFIX) throw cause
          path = `${base} (${attempt}).md`
        }
      }
      kept.set(what, path)
      // It is in the folder already: the index can take its time, or fail.
      void ensureSessionIndex(files).then(
        () => sessionFor(files).index.upsert(path, body),
        () => undefined,
      )
      void client.invalidateQueries({ queryKey: vaultKeys.allDirs })
      toast.show({
        message: 'Guardada en Notas.',
        action: {
          label: 'Abrir',
          onAction: () => void navigate({ to: '/vault', search: { note: path } }),
        },
      })
    } catch (cause) {
      toast.show({ tone: 'error', message: vaultErrorMessage(cause) })
    } finally {
      setSaving(false)
    }
  }
  return { save: files ? save : null, saving, saved: kept.has(what) }
}
