import type { ArtIconName } from './art/icon'

/**
 * What the app's navigation IS, as data.
 *
 * The desktop sidebar, the Mac's own bar and menu, the mobile tab bar and ⌘K are renderings
 * of this one list. The phone's used to be a filter of it with four slots, and nothing said
 * what happened to the rest: three destinations had no way to be reached.
 */

export interface NavItem {
  to: string
  label: string
  icon: ArtIconName
  /** Gets its own tab on a phone. Everything else lives behind "Más". */
  primary?: boolean
}

export interface NavGroup {
  /** What its places have in common. The first group needs no name: it is the day. */
  label: string | null
  items: NavItem[]
}

/** The places, by what one goes there for. */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: null,
    items: [
      { to: '/today', label: 'Hoy', icon: 'hoy', primary: true },
      { to: '/calendar', label: 'Calendario', icon: 'calendario' },
    ],
  },
  {
    label: 'Facultad',
    items: [
      { to: '/courses', label: 'Materias', icon: 'materias', primary: true },
      { to: '/finales', label: 'Finales', icon: 'finales', primary: true },
      { to: '/plan', label: 'Carrera', icon: 'carrera', primary: true },
    ],
  },
  {
    label: 'Estudio',
    items: [
      { to: '/aprender', label: 'Aprender', icon: 'aprender' },
      { to: '/vault', label: 'Notas', icon: 'notas' },
      { to: '/library', label: 'Material', icon: 'material' },
    ],
  },
]

/** Not places to be: icons in the dock at the foot of the rail. */
export const NAV_DOCK: NavItem[] = [{ to: '/settings', label: 'Ajustes', icon: 'ajustes' }]

export const NAV: NavItem[] = [...NAV_GROUPS.flatMap((group) => group.items), ...NAV_DOCK]

/**
 * ⌘1 to ⌘9 go to the sections, in order. Only in Campus's own window: in a browser
 * those keys belong to its tabs, and a hint that does something else is worse than none.
 */
export const APP_KEYS =
  typeof navigator !== 'undefined' &&
  /AppleWebKit/.test(navigator.userAgent) &&
  !/(Safari|Chrome|jsdom)\//.test(navigator.userAgent)

/** The tabs a phone shows directly. */
export const TAB_ITEMS = NAV.filter((item) => item.primary)

/** Every destination without a tab, two taps away through "Más", in the same groups. */
export const MORE_GROUPS: NavGroup[] = [...NAV_GROUPS, { label: null, items: NAV_DOCK }]
  .map((group) => ({ ...group, items: group.items.filter((item) => !item.primary) }))
  .filter((group) => group.items.length > 0)

export const MORE_ITEMS = MORE_GROUPS.flatMap((group) => group.items)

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
 * Hoy and Aprender have the composer and Finales its own button; a course already has its
 * own "Agregar entrega"; the material page IS an add form; the vault is an editor the button would sit on top of; settings has
 * nothing to add. Everywhere else the button is the thumb's way to capture.
 */
const NO_FLOATING_ADD = [
  /^\/$/,
  /^\/today/,
  /^\/finales/,
  /^\/aprender/,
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
