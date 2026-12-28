import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'

import { ArtIcon } from '@/components/art/icon'
import { GlassFill } from '@/components/glass/glass'
import { Button } from '@/components/ui/button'
import { clock, lineAt, PEOPLE } from '@/domain/script'
import { cn } from '@/lib/utils'

import { SourceCard, useCitedWords, type Shown } from './source-card'
import { leaveTalk, retryTalk, type TalkState } from './talk'

const STAGES = ['Armando el plan', 'Buscando', 'Escribiendo', 'Grabando'] as const
const FILM_STAGES = [...STAGES, 'Dibujando'] as const
const SPEEDS = [1, 1.25, 1.5, 2]
/** Where each one was left, for whoever looks at another screen and comes back. */
const places = new Map<string, number>()

/** Two people talking about it, with or without a film of it: their words, and what plays them, always at hand. */
export function TalkView({ talk }: { talk: TalkState }) {
  const { lines, media, stage, done, parts, passages, film } = talk
  const stages = film ? FILM_STAGES : STAGES
  const screen = useRef<HTMLVideoElement>(null)
  const [shown, setShown] = useState<Shown | null>(null)
  const words = useCitedWords(passages, (passage, anchor) => setShown({ passage, anchor }))
  const player = usePlayer(
    media?.url ?? null,
    media?.seconds ?? 0,
    talk.title,
    film ? screen : null,
  )
  const marks = media?.marks ?? []
  const now = media && player.started ? lineAt(marks, player.time) : -1
  const list = useRef<HTMLOListElement>(null)

  // What is being said stays in the middle of the window; a film is what is looked at.
  useEffect(() => {
    if (now >= 0 && player.playing && !film)
      list.current?.children[now]?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [now, player.playing, film])

  return (
    <div className="lesson talk">
      <header className="lesson-top">
        <h1 tabIndex={-1}>{talk.title}</h1>
        <Button variant="ghost" size="sm" onClick={leaveTalk}>
          {/* Half made there is nothing to go back to: it says what it does. */}
          {stage && !talk.error ? 'Cancelar' : 'Salir'}
        </Button>
      </header>

      {film ? (
        <div className="talk-film" data-ready={Boolean(media) || undefined}>
          {media ? null : <p aria-hidden="true">{talk.title}</p>}
          {/* Its words are written right below. */}
          <video ref={screen} playsInline aria-label={talk.title} onClick={player.toggle} />
        </div>
      ) : null}

      {/* One whose words are not beside it any more is only heard. */}
      {media && lines.length === 0 ? null : (
        <article className="reply-sheet glass" aria-label="Guion" aria-busy={stage !== null}>
          <GlassFill />
          {lines.length === 0 && parts.length > 0 ? (
            <ul className="research-plan">
              {parts.map((part) => (
                <li key={part}>{part}</li>
              ))}
            </ul>
          ) : null}
          <ol
            ref={list}
            className={cn('talk-lines', now >= 0 && 'is-playing')}
            data-recording={stage === 4 || undefined}
          >
            {lines.map((line, i) => (
              <li
                key={i}
                data-who={line.who}
                data-now={i === now || undefined}
                data-said={i < done || undefined}
              >
                {media && marks[i] !== undefined ? (
                  <button
                    type="button"
                    aria-label={`${PEOPLE[line.who]}, desde ${clock(marks[i])}`}
                    onClick={() => player.from(marks[i]!)}
                  >
                    <strong>{PEOPLE[line.who]}</strong>
                    <span>{clock(marks[i])}</span>
                  </button>
                ) : (
                  <div>
                    <strong>{PEOPLE[line.who]}</strong>
                  </div>
                )}
                <p>{words(line.text)}</p>
              </li>
            ))}
          </ol>
        </article>
      )}

      <div className="reply-more">
        <div className="talk-player glass">
          <GlassFill />
          {talk.error ? (
            <div role="alert" className="lesson-error">
              <p>{talk.error}</p>
              <Button variant="primary" onClick={retryTalk}>
                Probar de nuevo
              </Button>
              <Link to="/settings" search={{ seccion: 'asistente' }} className="quiet-link">
                Ver agentes
              </Link>
            </div>
          ) : stage ? (
            <div className="research-line">
              <p role="status">{stages[stage - 1]}</p>
              <span>
                {stage === 2 ? talk.looking : null}
                {stage === 4 ? `${done} de ${lines.length}` : null}
                {stage === 5 ? `${Math.round(talk.drawn * 100)} %` : null}
              </span>
              <ol aria-hidden="true">
                {stages.map((name, i) => (
                  <li
                    key={name}
                    data-state={i + 1 < stage ? 'done' : i + 1 === stage ? 'now' : undefined}
                  />
                ))}
              </ol>
            </div>
          ) : player.broken ? (
            <div role="alert" className="lesson-error">
              <p>Este archivo no se puede reproducir.</p>
            </div>
          ) : (
            <>
              <button
                type="button"
                className="talk-play"
                aria-label={player.playing ? 'Pausar' : film ? 'Ver' : 'Escuchar'}
                onClick={player.toggle}
              >
                <ArtIcon name={player.playing ? 'pausa' : 'jugar'} active />
              </button>
              <span className="talk-time">{clock(player.time)}</span>
              <input
                type="range"
                aria-label="Por dónde va"
                aria-valuetext={`${clock(player.time)} de ${clock(player.length)}`}
                min={0}
                max={Math.max(player.length, 0.1)}
                step={0.1}
                value={player.time}
                style={
                  { '--fill': player.length ? player.time / player.length : 0 } as CSSProperties
                }
                onChange={(event) => player.to(Number(event.target.value))}
              />
              <span className="talk-time">{clock(player.length)}</span>
              <button
                type="button"
                className="talk-speed"
                aria-label={`Velocidad: ${speedName(player.speed)}`}
                onClick={() =>
                  player.setSpeed(SPEEDS[(SPEEDS.indexOf(player.speed) + 1) % SPEEDS.length]!)
                }
              >
                {speedName(player.speed)}
              </button>
              {film ? (
                <button
                  type="button"
                  className="talk-full"
                  aria-label="Pantalla completa"
                  onClick={() => fill(screen.current)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M14 4h6v6M20 4l-6.5 6.5M10 20H4v-6M4 20l6.5-6.5" />
                  </svg>
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
      <SourceCard shown={shown} onClose={() => setShown(null)} />
    </div>
  )
}

const speedName = (speed: number) => `${String(speed).replace('.', ',')}×`

/** The whole screen. A Mac's web view only has the older name for it. */
function fill(video: HTMLVideoElement | null) {
  const older = video as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
  if (document.fullscreenEnabled) void video?.requestFullscreen().catch(() => undefined)
  else older?.webkitEnterFullscreen?.()
}

function usePlayer(
  url: string | null,
  seconds: number,
  title: string,
  /** Where it is seen, if it is. */
  screen: RefObject<HTMLVideoElement | null> | null,
) {
  const media = useRef<HTMLMediaElement | null>(null)
  const [time, setTime] = useState(0)
  const [length, setLength] = useState(seconds)
  const [playing, setPlaying] = useState(false)
  const [started, setStarted] = useState(false)
  const [broken, setBroken] = useState(false)
  const [speed, setSpeed] = useState(1)

  useEffect(() => {
    if (!url) return
    const sound = screen?.current ?? new Audio()
    const listening = new AbortController()
    const { signal } = listening
    sound.preload = 'auto'
    sound.src = url
    media.current = sound
    setLength(seconds)
    const place = places.get(url) ?? 0
    if (place > 0) {
      sound.currentTime = place
      setTime(place)
    }
    sound.addEventListener('timeupdate', () => setTime(sound.currentTime), { signal })
    const known = () => Number.isFinite(sound.duration) && setLength(sound.duration)
    sound.addEventListener('loadedmetadata', known, { signal })
    const plays = () => {
      setPlaying(true)
      setStarted(true)
    }
    sound.addEventListener('play', plays, { signal })
    sound.addEventListener('error', () => setBroken(true), { signal })
    sound.addEventListener('pause', () => setPlaying(false), { signal })
    // The keyboard's own play key, and what macOS shows as playing.
    if ('mediaSession' in navigator && 'MediaMetadata' in window)
      navigator.mediaSession.metadata = new MediaMetadata({ title, artist: 'Campus' })
    return () => {
      listening.abort()
      if (sound.ended) places.delete(url)
      else places.set(url, sound.currentTime)
      sound.pause()
      sound.removeAttribute('src')
      media.current = null
    }
  }, [url, seconds, title, screen])
  useEffect(() => {
    if (media.current) media.current.playbackRate = speed
  }, [speed, url])

  const play = () => void media.current?.play().catch(() => setPlaying(false))
  const to = (at: number) => {
    if (media.current) media.current.currentTime = at
    setTime(at)
  }
  return {
    time,
    length,
    playing,
    started,
    broken,
    speed,
    setSpeed,
    to,
    from: (at: number) => {
      to(at)
      play()
    },
    toggle: () => (playing ? media.current?.pause() : play()),
  }
}
