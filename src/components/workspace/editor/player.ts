import { Pause, Play } from 'lucide-react'

import { iconOf } from './icons'

const clock = (seconds: number) => {
  const whole = Number.isFinite(seconds) ? Math.floor(seconds) : 0
  const two = (n: number) => String(n).padStart(2, '0')
  const [h, m, s] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60]
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}
const SPEEDS = [1, 1.25, 1.5, 2]

/** The controls of a recording: play, where it is, how fast. */
export function playerFor(media: HTMLMediaElement): HTMLElement {
  const bar = document.createElement('div')
  bar.className = 'md-player'

  const play = document.createElement('button')
  play.type = 'button'
  play.className = 'md-player-play'
  const say = () => {
    const name = media.paused ? 'Reproducir' : 'Pausar'
    play.replaceChildren(iconOf(media.paused ? Play : Pause))
    play.setAttribute('aria-label', name)
    play.title = name
  }
  play.addEventListener('click', () => void (media.paused ? media.play() : media.pause()))

  const at = document.createElement('input')
  at.type = 'range'
  at.min = '0'
  at.step = '0.1'
  at.value = '0'
  at.setAttribute('aria-label', 'Momento')
  at.addEventListener('input', () => {
    media.currentTime = Number(at.value)
  })

  const time = document.createElement('span')
  time.className = 'md-player-time'
  const tell = () => {
    at.max = String(media.duration || 0)
    at.value = String(media.currentTime)
    at.style.setProperty('--fill', String(media.currentTime / (media.duration || 1)))
    at.setAttribute('aria-valuetext', clock(media.currentTime))
    time.textContent = `${clock(media.currentTime)} / ${clock(media.duration)}`
  }

  const speed = document.createElement('button')
  speed.type = 'button'
  speed.className = 'md-player-speed'
  speed.title = 'Velocidad'
  const sayRate = () => {
    speed.textContent = `${String(media.playbackRate).replace('.', ',')}×`
    speed.setAttribute('aria-label', `Velocidad ${speed.textContent}`)
  }
  speed.addEventListener('click', () => {
    const next = SPEEDS.indexOf(media.playbackRate) + 1
    media.playbackRate = SPEEDS[next % SPEEDS.length]!
  })

  for (const event of ['play', 'pause', 'ended']) media.addEventListener(event, say)
  for (const event of ['timeupdate', 'loadedmetadata', 'durationchange', 'seeked'])
    media.addEventListener(event, tell)
  media.addEventListener('ratechange', sayRate)
  say()
  tell()
  sayRate()
  bar.append(play, at, time, speed)
  return bar
}
