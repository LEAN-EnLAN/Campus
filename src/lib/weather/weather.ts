import { useEffect, useSyncExternalStore } from 'react'

import { readSky, type Sky } from '@/domain/weather'

/**
 * Rosario's sky, for the scene behind the glass.
 *
 * The one thing Campus asks the internet by itself, so it asks for the least: the
 * centre of the city, always the same point, whoever is asking and wherever they
 * are. No cookies, no referrer, nothing about the student. Off in Ajustes →
 * Apariencia; offline, or with an old answer, there is simply no weather.
 */
const URL =
  'https://api.open-meteo.com/v1/forecast?latitude=-32.95&longitude=-60.64&current=' +
  'temperature_2m,weather_code,cloud_cover,precipitation,wind_speed_10m,wind_direction_10m'
export const WEATHER_OFF_KEY = 'campus.weather-off'
const LAST_KEY = 'campus.weather'
const ASK_EVERY = 30 * 60_000
const GOOD_FOR = 2 * 60 * 60_000

interface State {
  on: boolean
  sky: Sky | null
}

const listeners = new Set<() => void>()
let state: State | null = null
/** When it was last asked, answered or not: a failure waits its turn too. */
let asked = 0

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Not remembered; it still applies to this window.
  }
}

/** The last answer, if it still says something about now. */
function lastSky(now: number): Sky | null {
  try {
    const last = JSON.parse(stored(LAST_KEY) ?? 'null') as { at: number; raw: unknown } | null
    if (!last || !(now - last.at < GOOD_FOR)) return null
    asked = Math.max(asked, last.at)
    return readSky(last.raw)
  } catch {
    return null
  }
}

function read(): State {
  state ??= { on: stored(WEATHER_OFF_KEY) === null, sky: lastSky(Date.now()) }
  return state
}
function change(next: State) {
  state = next
  for (const tell of listeners) tell()
}
const subscribe = (tell: () => void) => {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}

async function refresh() {
  const now = Date.now()
  if (!read().on || document.hidden || now - asked < ASK_EVERY) return
  asked = now
  try {
    const response = await fetch(URL, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(8000),
    })
    const raw: unknown = response.ok ? await response.json() : null
    const sky = readSky(raw)
    if (sky) {
      store(LAST_KEY, JSON.stringify({ at: now, raw }))
      if (read().on) change({ on: true, sky })
      return
    }
  } catch {
    // Offline is a normal way to study.
  }
  change({ ...read(), sky: lastSky(Date.now()) })
}

export function setWeatherOn(on: boolean) {
  store(WEATHER_OFF_KEY, on ? null : '1')
  if (!on) store(LAST_KEY, null)
  asked = 0
  change({ on, sky: null })
  void refresh()
}

/** What is known. Reading it asks nobody anything. */
export const useWeather = () => useSyncExternalStore(subscribe, read, read)

/** Keeps it fresh while something on screen shows it. */
export function useFreshWeather(wanted: boolean): Sky | null {
  const { on, sky } = useWeather()
  useEffect(() => {
    if (!wanted || !on) return
    const ask = () => void refresh()
    ask()
    const timer = window.setInterval(ask, 60_000)
    document.addEventListener('visibilitychange', ask)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', ask)
    }
  }, [wanted, on])
  return on ? sky : null
}
