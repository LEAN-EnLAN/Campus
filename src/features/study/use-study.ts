import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useToast } from '@/components/toast'
import { EMPTY_STUDY, type StudyData } from '@/domain/study-data'
import { useBackend } from '@/lib/backends/context'
import { queryKeys } from '@/lib/query-keys'

type Change = (current: StudyData) => StudyData

/**
 * The study document, and one way to change it.
 *
 * A change shows at once and is written behind it, one after another: tapping
 * twice never loses the first tap, and a failed write puts the screen back.
 */
export function useStudy() {
  const backend = useBackend()
  const queryClient = useQueryClient()
  const toast = useToast()
  const study = backend.study

  const query = useQuery({
    queryKey: queryKeys.study,
    enabled: study !== undefined,
    queryFn: () => study!.get(),
  })

  const mutation = useMutation({
    mutationKey: ['study'],
    scope: { id: 'study' },
    mutationFn: (change: Change) => study!.update(change),
    onMutate: async (change) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.study })
      queryClient.setQueryData<StudyData>(queryKeys.study, (now) => change(now ?? EMPTY_STUDY))
    },
    onError: () => {
      toast.show({ tone: 'error', message: 'No pudimos guardarlo. Probá de nuevo.' })
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: ['study'] }) > 1) return
      void queryClient.invalidateQueries({ queryKey: queryKeys.study })
    },
  })

  return {
    /** This workspace can keep a study plan. */
    available: study !== undefined,
    data: query.data ?? EMPTY_STUDY,
    isLoading: study !== undefined && query.isLoading,
    error: query.error as Error | null,
    change: (change: Change) => mutation.mutateAsync(change).catch(() => undefined),
  }
}
