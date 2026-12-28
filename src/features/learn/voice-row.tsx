import { Button } from '@/components/ui/button'

import type { useVoice } from './use-voice'

const PROBLEMS = {
  no_network: 'Se cortó la descarga. Sigue desde donde quedó.',
  no_space: 'No queda lugar en el disco.',
  damaged: 'Llegó dañada. Hay que bajarla de nuevo.',
}
const size = (bytes: number) => `${(bytes / 1e9).toFixed(1).replace('.', ',')} GB`

/** Ana y Leo: brought once, and then everything they say is said here. */
export function VoiceRow({
  with: { voice, bring, pause, forget },
  manage = false,
}: {
  with: ReturnType<typeof useVoice>
  /** Also when they are here, to give the space back. */
  manage?: boolean
}) {
  if (!voice?.speaks) return null
  const { state, bytes, total, problem } = voice.local
  if (state === 'unsupported' || (state === 'ready' && !manage)) return null
  const bringing = state === 'bringing'
  const part = total > 0 ? bytes / total : 0
  return (
    <div className="voice-row pane">
      <p>
        <strong>Ana y Leo</strong>
        <span role="status">
          {bringing
            ? `${size(bytes)} de ${size(total)}`
            : problem
              ? PROBLEMS[problem]
              : `Voces argentinas · ${size(total)}`}
        </span>
      </p>
      {bringing ? (
        <Button onClick={pause}>Pausar</Button>
      ) : state === 'ready' ? (
        <Button onClick={forget}>Borrar</Button>
      ) : (
        <Button variant="primary" onClick={bring}>
          {bytes > 0 && !problem ? 'Seguir' : 'Descargar'}
        </Button>
      )}
      <span
        aria-hidden="true"
        className="voice-row-line"
        data-on={bringing || undefined}
        style={{ scale: `${part} 1` }}
      />
    </div>
  )
}
