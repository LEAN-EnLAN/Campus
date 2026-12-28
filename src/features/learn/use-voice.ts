import { useQuery, useQueryClient } from '@tanstack/react-query'

import { useFiles } from '@/lib/files/context'
import { useWorkspace } from '@/lib/runtime/workspace'
import {
  bringVoices,
  forgetVoices,
  pauseVoices,
  voiceStatus,
  type VoiceStatus,
} from '@/lib/voice/client'

const KEY = ['voice']

/** What this computer can say, and the two voices that are brought once. */
export function useVoice(active = true) {
  const client = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: KEY,
    // A question that gets no answer does not take the voices away.
    queryFn: async () => (await voiceStatus()) ?? client.getQueryData<VoiceStatus>(KEY) ?? null,
    enabled: active,
    refetchInterval: ({ state }) => (state.data?.local.state === 'bringing' ? 700 : false),
    staleTime: 0,
    retry: false,
  })
  const change = (ask: () => Promise<VoiceStatus | null>) => () =>
    void ask().then(
      // Stopping takes a moment to be true.
      async (now) => {
        if (now) client.setQueryData(KEY, now)
        await new Promise((resolve) => setTimeout(resolve, 400))
        await client.invalidateQueries({ queryKey: KEY })
      },
    )
  return {
    voice: data ?? null,
    isLoading,
    bring: change(bringVoices),
    pause: change(pauseVoices),
    forget: change(forgetVoices),
  }
}

/** What was recorded before, the last one first. */
export function useRecordings(kind: 'audio' | 'video' | null) {
  const files = useFiles()
  const { vaultId } = useWorkspace()
  const { data } = useQuery({
    queryKey: ['recordings', vaultId, kind],
    queryFn: async () => {
      // The folder is made with the first one.
      const [folder, ends] =
        kind === 'video' ? (['Videos', /\.mp4$/i] as const) : (['Audios', /\.m4a$/i] as const)
      const found = await files!.listDir(folder).catch(() => [])
      return found
        .filter((entry) => entry.kind === 'file' && ends.test(entry.name))
        .sort((a, b) => b.mtimeMs - a.mtimeMs)
        .map((entry) => ({
          path: `${folder}/${entry.name}`,
          name: entry.name.replace(ends, ''),
          when: new Date(entry.mtimeMs),
        }))
    },
    enabled: kind !== null && files !== null,
    staleTime: 0,
    retry: false,
  })
  return data ?? []
}
