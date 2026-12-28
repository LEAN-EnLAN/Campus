import type { Scene } from '@/domain/scenes'
import { currentVaultId } from '@/lib/files/session'

/**
 * The page's side of `/__campus/voice`: a script said out loud on this computer and kept
 * in the folder. Contract: docs/desktop/AUDIO.md.
 *
 * Only the desktop app and `campus-serve` have it. Anywhere else every function answers
 * `null`: not an error, just not there.
 */
export interface Picture {
  title: string
  credit: string
  /** Where it is from; empty when it was drawn for this. */
  page: string
}

export interface Recording {
  id: number
  vault: string
  title: string
  done: number
  total: number
  path: string | null
  seconds: number
  /** When each line starts. */
  marks: number[]
  /** Of a film: how much of it is drawn, once its turn comes. */
  drawing: number | null
  pictures: Picture[]
  problem: string | null
}

export interface VoiceStatus {
  /** This computer can say something. */
  speaks: boolean
  /** The two who sound like people from here: a download, once. */
  local: {
    state: 'unsupported' | 'absent' | 'bringing' | 'ready'
    bytes: number
    total: number
    problem: 'no_network' | 'no_space' | 'damaged' | null
  }
  recording: boolean
  job: Recording | null
}

async function send(
  what: string,
  payload: object,
  signal?: AbortSignal,
): Promise<Response | null> {
  const token = typeof window === 'undefined' ? undefined : window.__CAMPUS_VAULT_TOKEN__
  if (!token) return null
  try {
    return await fetch(`/__campus/voice/${what}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-campus-capability': token },
      body: JSON.stringify({
        ...payload,
        // The folder's session as the server knows it today: a restart gives it another.
        ...('vault' in payload ? { vault: currentVaultId(String(payload.vault)) } : {}),
      }),
      signal,
    })
  } catch {
    return null
  }
}

async function status(what: string, payload: object = {}): Promise<VoiceStatus | null> {
  const response = await send(what, payload)
  if (response?.status !== 200) return null
  // A static host or the dev server answers with a page.
  const now = (await response.json().catch(() => null)) as VoiceStatus | null
  return now?.local ? now : null
}

export const voiceStatus = () => status('status')
export const bringVoices = () => status('bring')
export const pauseVoices = () => status('pause')
export const forgetVoices = () => status('forget')
export const stopRecording = () => status('stop')
/** `null` when it could not start: something else is being recorded. */
export const makeRecording = (
  vault: string,
  title: string,
  lines: readonly { who: 0 | 1; text: string }[],
  /** With something to look at, it is a film. */
  film?: { scenes: readonly Scene[]; pictures: 'commons' | 'codex' },
) => status('make', { vault, title, lines, ...film })

const RANGE = /^bytes (\d+)-(\d+)\/(\d+)$/

/**
 * The recording itself, to hand to a player. It comes in pieces, so that nobody holds an
 * hour of film whole to send it. `null` if any of it is missing: half a film is not one.
 */
export async function readRecording(
  vault: string,
  path: string,
  signal?: AbortSignal,
): Promise<Blob | null> {
  const pieces: Blob[] = []
  let at = 0
  let whole: number | null = null
  while (whole === null || at < whole) {
    const response = await send('read', { vault, path, from: at }, signal)
    if (response?.status !== 206) return null
    const [, from, to, total] =
      RANGE.exec(response.headers.get('content-range') ?? '')?.map(Number) ?? []
    const piece = await response.blob().catch(() => null)
    if (signal?.aborted || !piece || total === undefined) return null
    // Another size half way is another file.
    if (from !== at || piece.size !== to! + 1 - at || total !== (whole ?? total)) return null
    pieces.push(piece)
    at += piece.size
    whole = total
  }
  return new Blob(pieces, { type: pieces[0]!.type })
}

const PROBLEMS: Record<string, string> = {
  stopped: 'La frenaste.',
  no_voice: 'Esta Mac no tiene una voz en español. Descargá las voces y probá de nuevo.',
  no_space: 'No queda lugar en el disco.',
  cannot_save: 'No pudimos guardarlo en tu carpeta.',
  film_failed: 'No pudimos dibujar el video. Probá de nuevo.',
  unsupported: 'Esta computadora no puede grabar.',
}
export const recordingProblem = (code: string | null) =>
  PROBLEMS[code ?? ''] ?? 'La voz se cortó. Probá de nuevo.'
