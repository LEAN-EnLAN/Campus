import { useNavigate, useRouterState } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'

import { useToast } from '@/components/toast'

import { useTalk } from './talk'

/** A recording goes on while the student is somewhere else: it says when it is there. */
export function TalkNotice() {
  const talk = useTalk()
  const toast = useToast()
  const navigate = useNavigate()
  const here = useRouterState({ select: (s) => s.location.pathname === '/aprender' })
  const making = useRef(false)
  const ready = Boolean(talk?.media)
  const failed = Boolean(talk?.error)
  const what = talk?.film ? 'video' : 'audio'

  useEffect(() => {
    const was = making.current
    making.current = talk !== null && !ready && !failed
    if (!was || here || !(ready || failed)) return
    toast.show({
      message: ready ? `Tu ${what} está listo.` : `No pudimos hacer tu ${what}.`,
      tone: ready ? 'info' : 'error',
      action: {
        label: ready && !talk?.film ? 'Escuchar' : 'Ver',
        onAction: () => void navigate({ to: '/aprender' }),
      },
    })
    // Once, when it ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [talk !== null, ready, failed])
  return null
}
