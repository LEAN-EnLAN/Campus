import type { StudyPart } from '@/domain/study-data'

/**
 * What is behind the glass: one sheet of cloth, white by day and graphite at
 * night, rendered on the GPU once per size, theme and hour (see SCENE in
 * shaders.ts). No drawing and no coloured glows: only folds and the lamp, which
 * moves with the hour. The folds are what the panes in front have to bend.
 */
export interface SceneLook {
  dark: boolean
  part: StudyPart
  /** Folds at full depth (Hoy), or pressed almost flat (everywhere else). */
  full: boolean
}

/** Which light it is right now. */
export function partAt(now: Date): StudyPart {
  const h = now.getHours()
  if (h >= 7 && h < 18) return 'day'
  return h >= 18 && h < 21 ? 'dusk' : 'night'
}

/** Darkest and lightest grey the cloth may reach. Text sits on it: scene.test.ts. */
export const TONES = {
  light: [0.875, 0.985],
  dark: [0.028, 0.135],
} as const

/** The same for the clouds: they stand out from the cloth behind them. */
export const CLOUDS = {
  light: [0.86, 1],
  dark: [0.04, 0.21],
} as const
/** There is always some cloud to look at, on the clearest day too. */
export const LEAST_CLOUD = 0.46

/** The air of a clear sky, behind the clouds. Text sits on it too. */
export const AIR = {
  light: [0.835, 0.91, 0.985],
  dark: [0.032, 0.05, 0.092],
} as const

/** Where the lamp stands and the breath of colour it has. */
export const LAMPS: Record<
  StudyPart,
  { from: readonly [number, number, number]; tint: readonly [number, number, number] }
> = {
  day: { from: [-0.45, -0.62, 0.64], tint: [-0.006, 0, 0.006] },
  dusk: { from: [-0.8, 0.12, 0.58], tint: [0.014, 0, -0.012] },
  night: { from: [0.62, -0.5, 0.6], tint: [-0.004, -0.003, 0.01] },
}
