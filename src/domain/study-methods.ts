import type { StudyGoal } from './study-plan'

/**
 * Ways of studying, taught one at a time with tonight's work as the excuse.
 *
 * The app says what to do and claims nothing about how well it works. Why these: Dunlosky, Rawson, Marsh, Nathan &
 * Willingham (2013), "Improving Students' Learning With Effective Learning
 * Techniques", Psychological Science in the Public Interest 14(1), 4–58: high
 * utility for practice testing and distributed practice, moderate for
 * interleaving and self-explanation, low for rereading and highlighting. One block
 * and a break has no evidence of its own there: it is only a way to get started.
 */
export interface StudyMethod {
  id: 'recuerdo' | 'espaciado' | 'intercalado' | 'explicar' | 'pomodoro'
  name: string
  /** What to do in the next block, in one breath. */
  now: string
}

export const STUDY_METHODS: readonly StudyMethod[] = [
  {
    id: 'pomodoro',
    name: 'Un bloque y un corte',
    now: 'Una sola cosa hasta que suene. El celu, en otra pieza.',
  },
  {
    id: 'recuerdo',
    name: 'Cerrá el apunte',
    now: 'Los últimos 3 minutos, cerrá todo y escribí lo que te acordás.',
  },
  {
    id: 'intercalado',
    name: 'Mezclá los temas',
    now: 'No hagas diez iguales: alterná dos o tres tipos de ejercicio.',
  },
  {
    id: 'explicar',
    name: 'Explicáselo a alguien',
    now: 'Al terminar, contá el tema en voz alta como si el otro no supiera nada.',
  },
  {
    id: 'espaciado',
    name: 'Volvé a lo de antes',
    now: 'Arrancá con dos cosas de hace unos días antes de seguir con lo nuevo.',
  },
]

const EXERCISES = /ejercicio|problema|parcial|guia|guía/i

/**
 * Tonight's method. The first block ever is about starting; then it rotates over
 * what suits the work, one per study day so there is time to try it.
 */
export function methodFor(
  goal: Pick<StudyGoal, 'unit'> | null,
  studyDaysSoFar: number,
): StudyMethod {
  if (studyDaysSoFar === 0) return STUDY_METHODS[0]!
  const order: StudyMethod['id'][] = EXERCISES.test(goal?.unit ?? '')
    ? ['recuerdo', 'intercalado', 'espaciado', 'explicar']
    : ['recuerdo', 'explicar', 'espaciado']
  const id = order[(studyDaysSoFar - 1) % order.length]!
  return STUDY_METHODS.find((m) => m.id === id)!
}
