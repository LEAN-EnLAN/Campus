import { ArtIcon, type ArtIconName } from '@/components/art/icon'
import { cn } from '@/lib/utils'

import { ILLUSTRATIONS, type IllustrationName } from './illustrations'

/** Max rendered width per size. A drawing is a mark beside the words, not a banner. */
const SIZE = {
  icon: 'size-12',
  xs: 'size-14',
  sm: 'size-16',
  md: 'size-20',
  lg: 'size-24',
} as const

/** First match wins: the slot's name already says which object it is about. */
const GLYPHS: readonly (readonly [RegExp, ArtIconName])[] = [
  [/finals/, 'finales'],
  [/calendar/, 'calendario'],
  [/notes|note|vault|folder|workspace|account-local/, 'notas'],
  [/material|resource|link/, 'material'],
  [/filter|not-found|search/, 'buscar'],
  [/course|subject|program/, 'materias'],
  [/plan|career|onboarding|progress/, 'carrera'],
  [/assistant/, 'agente'],
  [/night|evening/, 'noche'],
  [/today|ambient/, 'hoy'],
  [/ready|done|export/, 'listo'],
  [/appearance/, 'foco'],
]

function glyphFor(name: string): ArtIconName {
  return GLYPHS.find(([pattern]) => pattern.test(name))?.[1] ?? 'ajustes'
}

/**
 * A registered illustration, drawn with the app's own marks.
 *
 * Accessibility is a decision the caller makes, not a default:
 *   - `decorative`  the heading/text beside it already says it: hidden.
 *   - otherwise     the registry's Spanish description is announced.
 *   - `alt`         override when the surface needs a more specific sentence.
 * It never carries a state, an action or a label: those stay in the HTML.
 */
export function Illustration({
  name,
  decorative = false,
  alt,
  size = 'md',
  fit = 'contain',
  className,
}: {
  name: IllustrationName
  decorative?: boolean
  alt?: string
  size?: keyof typeof SIZE
  /** `crop` fills the caller's frame instead of bringing its own tile. */
  fit?: 'contain' | 'crop'
  className?: string
}) {
  const crop = fit === 'crop'
  return (
    <span
      className={cn('art-tile', crop ? 'art-tile-bare size-full' : SIZE[size], className)}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : (alt ?? ILLUSTRATIONS[name].alt)}
      aria-hidden={decorative ? true : undefined}
    >
      <ArtIcon name={glyphFor(name)} active />
    </span>
  )
}
