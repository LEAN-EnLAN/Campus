import { Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import { Button } from '@/components/ui/button'

import { prefersStill } from './still'
import { Title } from './title'

/** The second its poster was taken at: playing goes on from that picture, with no cut. */
const POSTER = 0.955

/** Where landing.css gives the film its upright box. */
const NARROW = '(max-width: 40em)'
const narrow = () => window.matchMedia?.(NARROW).matches ?? false
function whenItChanges(tell: () => void) {
  const query = window.matchMedia?.(NARROW)
  query?.addEventListener('change', tell)
  return () => query?.removeEventListener('change', tell)
}

/** The browser's own "less data" setting, where it tells. */
const savesData = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ===
  true

/**
 * Campus being used: the real demo, filmed (scripts/film). It plays while it is on
 * screen, has no sound, and can always be stopped. Someone who asked for less motion, or
 * for less data, gets its first picture and the button; until it plays, not a byte of it is
 * downloaded.
 *
 * There are two, wide and upright, with the same thing at the same second. A `<source
 * media>` is chosen once, on loading: a window made wider afterwards kept the upright one,
 * cropped and blown up. Here the file follows the window.
 */
export function Film() {
  const video = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const name = useSyncExternalStore(whenItChanges, narrow) ? 'film-tall' : 'film'
  /** The second it was at, for the other one to go on from. */
  const second = useRef(POSTER)
  /** Stopped by hand: it does not start again on its own. */
  const stopped = useRef<boolean>(null)

  useEffect(() => {
    const film = video.current
    if (!film || typeof IntersectionObserver === 'undefined') return
    stopped.current ??= prefersStill() || savesData()
    film.currentTime = second.current
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) film.pause()
        else if (!stopped.current) void film.play().catch(() => undefined)
      },
      { threshold: 0.35 },
    )
    observer.observe(film)
    return () => {
      observer.disconnect()
      setPlaying(false)
    }
  }, [name])

  function toggle() {
    const film = video.current
    if (!film) return
    stopped.current = !film.paused
    if (film.paused) void film.play().catch(() => undefined)
    else film.pause()
  }

  return (
    <section id="video" aria-labelledby="lp-film" className="lp-film">
      <div className="lp-head">
        <Title id="lp-film">Campus en 18 segundos.</Title>
      </div>
      <figure>
        <video
          key={name}
          ref={video}
          src={`/landing/${name}.mp4`}
          muted
          loop
          playsInline
          preload="none"
          poster={`/landing/${name}.webp`}
          aria-label="Alguien escribe que tiene que entregar 80 páginas, elige cuántas noches estudiar, mira qué materias le abre cada final, estudia un rato y termina."
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(event) => (second.current = event.currentTarget.currentTime)}
        />
        <Button
          size="icon-touch"
          className="lp-play"
          aria-label={playing ? 'Pausar el video' : 'Reproducir el video'}
          onClick={toggle}
        >
          {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        </Button>
      </figure>
    </section>
  )
}
