import { useEffect, useRef, useState } from 'react'

import { ArtIcon } from '@/components/art/icon'
import {
  agentErrorText,
  startDictation,
  type Dictation,
  type DictationEngine,
} from '@/lib/agent/client'

import { VoiceWave } from './voice-wave'

/**
 * The microphone. Words land in the box while they are said, and nothing is sent
 * until the student sends it.
 */
export function DictateButton({
  engine,
  onStart,
  onText,
  onError,
}: {
  engine: DictationEngine
  onStart: () => void
  /** Everything heard so far in this dictation. */
  onText: (text: string) => void
  onError: (message: string) => void
}) {
  const [state, setState] = useState<
    'idle' | 'starting' | 'preparing' | 'listening' | 'writing'
  >('idle')
  const recording = useRef<Dictation | null>(null)
  const level = useRef(0)

  // Leaving the screen lets go of the microphone.
  useEffect(() => () => void recording.current?.cancel(), [])

  async function start() {
    onStart()
    setState('starting')
    level.current = 0
    try {
      const dictation = await startDictation({
        engine,
        onEvent: (event) => {
          if (event.type === 'preparing') setState('preparing')
          else if (event.type === 'level') {
            setState((now) => (now === 'writing' ? now : 'listening'))
            level.current = event.level
          } else if (event.type === 'partial' || event.type === 'final') onText(event.text)
          else if (event.type === 'error') onError(agentErrorText(event.code))
          else if (event.type === 'done') {
            recording.current = null
            setState('idle')
          }
        },
      })
      recording.current = dictation
      if (!dictation) setState('idle')
    } catch (cause) {
      setState('idle')
      onError(cause instanceof Error ? cause.message : agentErrorText('dictation_failed'))
    }
  }

  const listening = state === 'listening' || state === 'starting' || state === 'preparing'
  return (
    <>
      {state === 'preparing' ? (
        <span role="status" className="composer-note">
          Bajando el modelo de voz…
        </span>
      ) : null}
      <button
        type="button"
        className="composer-mic group"
        aria-pressed={listening}
        aria-label={listening ? 'Terminar de dictar' : 'Dictar'}
        disabled={state === 'writing'}
        onClick={() => {
          if (!listening) void start()
          else {
            setState('writing')
            void recording.current?.stop()
          }
        }}
      >
        {listening ? <VoiceWave level={level} /> : <ArtIcon name="microfono" />}
      </button>
    </>
  )
}
