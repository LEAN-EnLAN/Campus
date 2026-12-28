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

  const query = useQuery({
    queryKey: queryKeys.study,
    queryFn: () => backend.study.get(),
  })

  const mutation = useMutation({
    mutationKey: ['study'],
    scope: { id: 'study' },
    mutationFn: (change: Change) => backend.study.update(change),
    onMutate: async (change) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.study })
      const before = queryClient.getQueryData<StudyData>(queryKeys.study)
      queryClient.setQueryData<StudyData>(queryKeys.study, (now) => change(now ?? EMPTY_STUDY))
      return { before }
    },
    onError: (_error, _change, was) => {
      // Reading it again would do, but what refuses a write may refuse a read too.
      if (was?.before && queryClient.isMutating({ mutationKey: ['study'] }) === 1)
        queryClient.setQueryData(queryKeys.study, was.before)
      toast.show({ tone: 'error', message: 'No pudimos guardarlo. Probá de nuevo.' })
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: ['study'] }) > 1) return
      void queryClient.invalidateQueries({ queryKey: queryKeys.study })
    },
  })

  return {
    data: query.data ?? EMPTY_STUDY,
    isLoading: query.isLoading,
    /** Only when there is nothing to show: a refresh that fails takes nothing away. */
    error: query.data === undefined ? (query.error as Error | null) : null,
    refetch: () => void query.refetch(),
    change: (change: Change) => mutation.mutateAsync(change).catch(() => undefined),
  }
}
