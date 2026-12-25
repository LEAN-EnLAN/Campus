import {
  CircleUserRound,
  FolderOpen,
  GraduationCap,
  Palette,
  MessageCircleMore,
  Timer,
  type LucideIcon,
} from 'lucide-react'

/**
 * Ajustes' URL contract: `/settings?seccion=apariencia` opens one section.
 * Anything that is not a known section is dropped, so the screen falls back to
 * its default instead of guessing.
 */
export const SETTINGS_SECTIONS = [
  'estudio',
  'carrera',
  'apariencia',
  'asistente',
  'cuenta',
] as const

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]

/** What a wide screen shows when the URL names no section. */
export const DEFAULT_SETTINGS_SECTION: SettingsSection = 'estudio'

export interface SettingsSearch {
  seccion?: SettingsSection
}

/** Sections that were pages of their own and now live inside Cuenta. */
const MERGED: Record<string, SettingsSection> = {
  espacio: 'cuenta',
  privacidad: 'cuenta',
  datos: 'cuenta',
}

export function parseSettingsSearch(search: Record<string, unknown>): SettingsSearch {
  if (typeof search.seccion !== 'string') return {}
  const seccion = SETTINGS_SECTIONS.find((id) => id === search.seccion)
  const found = seccion ?? MERGED[search.seccion]
  return found ? { seccion: found } : {}
}

/**
 * The old one-page Ajustes was addressed by anchors (`/settings#asistente`,
 * `#settings-export`). Bookmarks and links that still carry one land on the
 * section that now holds that content.
 */
const LEGACY_ANCHORS: Record<string, SettingsSection> = {
  asistente: 'asistente',
  'settings-assistant': 'asistente',
  'settings-academic': 'carrera',
  'settings-appearance': 'apariencia',
  'settings-workspace': 'cuenta',
  'settings-privacy': 'cuenta',
  'settings-export': 'cuenta',
  'settings-account': 'cuenta',
  'settings-delete-account': 'cuenta',
}

export function sectionFromLegacyHash(hash: string): SettingsSection | null {
  return LEGACY_ANCHORS[hash.replace(/^#/, '')] ?? null
}

export interface SettingsNavItem {
  id: SettingsSection
  label: string
  icon: LucideIcon
}

/** The sections. Without an account (Local) the last one is about the folder. */
export function settingsNav({
  hasAccount,
}: {
  hasAccount: boolean
}): readonly SettingsNavItem[] {
  return [
    { id: 'estudio', label: 'Estudio', icon: Timer },
    { id: 'carrera', label: 'Carrera', icon: GraduationCap },
    { id: 'apariencia', label: 'Apariencia', icon: Palette },
    { id: 'asistente', label: 'Agentes', icon: MessageCircleMore },
    hasAccount
      ? { id: 'cuenta', label: 'Cuenta', icon: CircleUserRound }
      : { id: 'cuenta', label: 'Tus datos', icon: FolderOpen },
  ]
}
