/**
 * The sky over Rosario, read from Open-Meteo's `current` block. Pure: it takes
 * whatever came over the wire and gives back a sky or nothing. The scene behind
 * the glass draws it (components/glass); nothing else in Campus depends on it.
 */
export interface Sky {
  /** 0 clear to 1 overcast. */
  cover: number
  /** 0 dry to 1 pouring. */
  rain: number
  fog: boolean
  storm: boolean
  /** Where the wind pushes the clouds, km/h. Right and down are positive. */
  wind: readonly [number, number]
  /** Whole degrees, °C. */
  degrees: number
  /** "nublado", "lluvia"… as it is said. */
  words: string
}

/** WMO codes as the API documents them, from the last that applies. */
const WORDS: [from: number, words: string][] = [
  [0, 'despejado'],
  [2, 'algo nublado'],
  [3, 'nublado'],
  [45, 'niebla'],
  [51, 'llovizna'],
  [61, 'lluvia'],
  [65, 'lluvia fuerte'],
  [66, 'lluvia'],
  [71, 'nieve'],
  [80, 'chaparrones'],
  [85, 'nieve'],
  [95, 'tormenta'],
]
const clamp = (value: number) => Math.min(1, Math.max(0, value))

export function readSky(raw: unknown): Sky | null {
  const now = (raw as { current?: Record<string, unknown> } | null)?.current
  const read = (key: string) => {
    const value = now?.[key]
    return typeof value === 'number' && Number.isFinite(value) ? value : null
  }
  const code = read('weather_code')
  const cover = read('cloud_cover')
  const degrees = read('temperature_2m')
  if (code === null || cover === null || degrees === null) return null

  const wet = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95
  // The direction is where it comes FROM, clockwise from the north.
  const from = ((read('wind_direction_10m') ?? 270) * Math.PI) / 180
  const speed = Math.min(80, Math.max(0, read('wind_speed_10m') ?? 0))
  return {
    cover: clamp(cover / 100),
    // Falling in the last quarter of an hour, mm. A wet code with none is a drizzle.
    rain: wet ? clamp(Math.max(0.25, (read('precipitation') ?? 0) / 3)) : 0,
    fog: code === 45 || code === 48,
    storm: code >= 95,
    wind: [-Math.sin(from) * speed, Math.cos(from) * speed],
    degrees: Math.round(degrees) || 0,
    words: WORDS.filter(([start]) => code >= start).at(-1)?.[1] ?? 'despejado',
  }
}
