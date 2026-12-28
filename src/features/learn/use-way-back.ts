import { useNavigate } from '@tanstack/react-router'

import { useToast } from '@/components/toast'

/** Leaving something that is not kept anywhere: said, with the way back to it. */
export function useWayBack() {
  const toast = useToast()
  const navigate = useNavigate()
  return (message: string, back: () => void) =>
    toast.show({
      message,
      action: {
        label: 'Deshacer',
        onAction: () => {
          back()
          void navigate({
            to: '/aprender',
            // From here itself, to the same way of learning. The sign-in page has a `modo` too.
            search: ({ modo }) => (modo && modo !== 'entrar' ? { modo } : {}),
          })
        },
      },
    })
}
