import type { ArtIconName } from './art/icon'

/**
 * What the app's navigation IS, as data.
 *
 * The desktop sidebar and the mobile tab bar are two renderings of this one
 * list. They used to be a list and a filter of it, which is how three
 * destinations ended up with no way to be reached on a phone: the filter had
 * four slots and nothing said what happened to the rest.
 */

export interface NavItem {
  to: string
  label: string
  icon: ArtIconName
  /** What studying is about: large in the rail. The rest is chrome. */
  main?: boolean
  /** Gets its own tab on a phone. Everything else lives behind "Más". */
  primary?: boolean
}

export const NAV: NavItem[] = [
  { to: '/today', label: 'Hoy', icon: 'hoy', main: true, primary: true },
  { to: '/finales', label: 'Finales', icon: 'finales', main: true, primary: true },
  { to: '/plan', label: 'Carrera', icon: 'carrera', main: true, primary: true },
  { to: '/courses', label: 'Materias', icon: 'materias', main: true, primary: true },
  { to: '/vault', label: 'Notas', icon: 'notas', main: true },
  { to: '/calendar', label: 'Calendario', icon: 'calendario' },
  { to: '/library', label: 'Material', icon: 'material' },
  { to: '/settings', label: 'Ajustes', icon: 'ajustes' },
]

/**
 * ⌘1 to ⌘8 go to the sections, in order. Only in Campus's own window: in a browser
 * those keys belong to its tabs, and a hint that does something else is worse than none.
 */
export const APP_KEYS =
  typeof navigator !== 'undefined' &&
  /AppleWebKit/.test(navigator.userAgent) &&
  !/(Safari|Chrome|jsdom)\//.test(navigator.userAgent)

/** The tabs a phone shows directly. */
export const TAB_ITEMS = NAV.filter((item) => item.primary)

/** Every destination without a tab: two taps away through "Más". */
export const MORE_ITEMS = NAV.filter((item) => !item.primary)

/** Is `to` the section the student is in? Hoy also owns the bare `/`. */
export function isCurrentSection(pathname: string, to: string): boolean {
  return to === '/today'
    ? pathname === '/' || pathname.startsWith('/today')
    : pathname.startsWith(to)
}

/** Is the student somewhere that lives behind "Más"? */
export function isInMore(pathname: string): boolean {
  return MORE_ITEMS.some((item) => isCurrentSection(pathname, item.to))
}

/**
 * Routes where the floating "+" must not appear.
 *
 * Hoy has the composer and Finales its own button; a course already has its own "Agregar entrega"; the material page IS an add
 * form; the vault is an editor the button would sit on top of; settings has
 * nothing to add. Everywhere else the button is the thumb's way to capture.
 */
const NO_FLOATING_ADD = [
  /^\/$/,
  /^\/today/,
  /^\/finales/,
  /^\/courses\/[^/]+/,
  /^\/library/,
  /^\/vault/,
  /^\/settings/,
]

export function showsFloatingAdd(pathname: string): boolean {
  return !NO_FLOATING_ADD.some((pattern) => pattern.test(pathname))
}

const TITLE_SUFFIX = 'Campus'

const OTHER_TITLES: Record<string, string> = {
  '/onboarding': 'Tu carrera',
  '/login': 'Entrar',
}

/**
 * The browser-tab title for a path. Every tab used to say "Campus", so five open
 * tabs were indistinguishable and a screen reader announced nothing on navigation.
 */
export function titleForPath(pathname: string, subjectName?: string | null): string {
  if (/^\/courses\/[^/]+/.test(pathname)) return `${subjectName ?? 'Materia'} · ${TITLE_SUFFIX}`
  const section = NAV.find((item) => isCurrentSection(pathname, item.to))
  if (section) return `${section.label} · ${TITLE_SUFFIX}`
  const other = OTHER_TITLES[pathname]
  return other ? `${other} · ${TITLE_SUFFIX}` : TITLE_SUFFIX
}
