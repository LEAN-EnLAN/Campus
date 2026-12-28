import { useNavigate, useRouterState } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'

import { useToast } from '@/components/toast'

import { useBlockSign } from './use-block'
import { useStudy } from './use-study'

/**
 * The block, on every other screen: it keeps the clock (and its bell) going from the
 * app's frame, and says when the time is up. On Hoy the screen itself says it.
 */
export function BlockWatch() {
  const { block } = useBlockSign()
  const mark = useBlockMark()
  const toast = useToast()
  const navigate = useNavigate()
  const here = useRouterState({ select: (s) => s.location.pathname === '/today' })
  const phase = block?.phase
  /** A block of another folder rings, and that is all: there is nothing of it here. */
  const mine = mark !== null
  const last = useRef({ phase, mine })

  useEffect(() => {
    const { phase: was, mine: known } = last.current
    last.current = { phase, mine }
    if (here || !known) return
    const over = was === 'running' && phase === 'asking'
    if (!over && !(was === 'break' && phase === undefined)) return
    toast.show({
      message: over ? 'Terminó el bloque.' : 'Terminó el descanso.',
      action: {
        label: over ? 'Anotar' : 'Seguir',
        onAction: () => void navigate({ to: '/today' }),
      },
    })
    // Once, when it ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, mine])
  return null
}

/**
 * What Hoy's place in the navigation says of a block while the student is elsewhere:
 * "12 min", or that it is over. Null without one, or when it is of another folder.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useBlockMark(): { short: string; long: string } | null {
  const { block, minutes } = useBlockSign()
  const { goals } = useStudy().data
  if (!block || !goals.some((goal) => goal.id === block.goalId)) return null
  const short = `${minutes} min`
  switch (block.phase) {
    case 'asking':
      return { short: 'Fin', long: 'terminó el bloque' }
    case 'break':
      return { short, long: `${short} de descanso` }
    case 'paused':
      return { short, long: `en pausa, quedan ${short}` }
    default:
      return { short, long: `quedan ${short}` }
  }
}
