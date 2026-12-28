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

  /** What was asked for while the microphone was still opening. */
  const wanted = useRef<'on' | 'stop' | 'gone'>('on')
  const want = () => wanted.current

  // Leaving the screen lets go of the microphone, also the one that is still opening.
  useEffect(() => {
    wanted.current = 'on'
    return () => {
      wanted.current = 'gone'
      void recording.current?.cancel()
    }
  }, [])

  async function start() {
    onStart()
    wanted.current = 'on'
    setState('starting')
    level.current = 0
    try {
      const dictation = await startDictation({
        engine,
        onEvent: (event) => {
          if (want() === 'gone') return
          if (event.type === 'preparing') setState('preparing')
          else if (event.type === 'level') {
            setState((now) => (now === 'idle' || now === 'writing' ? now : 'listening'))
            level.current = event.level
          } else if (event.type === 'partial' || event.type === 'final') onText(event.text)
          else if (event.type === 'error') onError(agentErrorText(event.code))
          else if (event.type === 'done') {
            recording.current = null
            setState('idle')
          }
        },
      })
      if (want() === 'gone') return void dictation?.cancel()
      if (!dictation) return setState('idle')
      recording.current = dictation
      if (want() === 'stop') void dictation.stop()
    } catch (cause) {
      if (want() === 'gone') return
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
            wanted.current = 'stop'
            void recording.current?.stop()
          }
        }}
      >
        {listening ? <VoiceWave level={level} /> : <ArtIcon name="microfono" />}
      </button>
    </>
  )
}
