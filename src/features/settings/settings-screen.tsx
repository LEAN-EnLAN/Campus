import { Link, useSearch } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Activity, useEffect, useState, type ComponentType, type CSSProperties } from 'react'

import { useBackend } from '@/lib/backends/context'
import { useRequiresAccount } from '@/lib/runtime/identity'

import { AccountSection } from './account-section'
import { AgentsSection } from './agents-section'
import { AppearanceSection } from './appearance-section'
import { CareerSection } from './career-section'
import {
  DEFAULT_SETTINGS_SECTION,
  parseSettingsSearch,
  settingsNav,
  type SettingsNavItem,
  type SettingsSection,
} from './settings-sections'
import { StudySection } from './study-section'

const SECTIONS: Record<SettingsSection, ComponentType> = {
  estudio: StudySection,
  carrera: CareerSection,
  apariencia: AppearanceSection,
  asistente: AgentsSection,
  cuenta: AccountSection,
}

/** Ajustes reopens where it was left, for as long as the window is open. */
const LAST = 'campus.settings.section'
function lastSection(): SettingsSection {
  try {
    const seccion: unknown = sessionStorage.getItem(LAST)
    return parseSettingsSearch({ seccion }).seccion ?? DEFAULT_SETTINGS_SECTION
  } catch {
    return DEFAULT_SETTINGS_SECTION
  }
}

/**
 * Ajustes: the sections, and one of them at a time, addressed by `?seccion=`.
 * On a wide screen the two sit side by side and no section in the URL means the
 * default one. On a phone the list IS the page until a section is picked, which
 * then carries a way back. Which of the two a phone shows is CSS on `data-view`,
 * so the markup is the same at every width.
 *
 * Nothing here loads twice: a section already seen stays as it was behind the one on
 * screen, moving between them is no page change, and coming back opens the last one.
 */
export function SettingsScreen() {
  const backend = useBackend()
  const requiresAccount = useRequiresAccount()
  const { seccion: requested } = parseSettingsSearch(useSearch({ strict: false }))
  const nav = settingsNav({ hasAccount: requiresAccount || Boolean(backend.account) })
  const [left, setLeft] = useState(lastSection)
  if (requested && requested !== left) setLeft(requested)
  const active = requested ?? left
  useEffect(() => {
    try {
      sessionStorage.setItem(LAST, active)
    } catch {
      /* it opens on the first one */
    }
  }, [active])
  const [seen, setSeen] = useState<readonly SettingsSection[]>([active])
  if (!seen.includes(active)) setSeen([...seen, active])

  return (
    <div className="blue-screen settings" data-view={requested ? 'section' : 'list'}>
      <header className="blue-screen-head">
        <h1 className="blue-screen-title">Ajustes</h1>
      </header>

      <div className="settings-layout">
        <SettingsNav items={nav} active={active} />
        <div className="settings-main">
          {requested ? (
            <Link to="/settings" className="settings-back">
              <ChevronLeft aria-hidden="true" />
              Ajustes
            </Link>
          ) : null}
          <section aria-labelledby="settings-title">
            <h2 id="settings-title" className="settings-title">
              {nav.find((item) => item.id === active)?.label}
            </h2>
            {seen.map((id) => {
              const Section = SECTIONS[id]
              return (
                <Activity key={id} mode={id === active ? 'visible' : 'hidden'}>
                  <div className="settings-panel">
                    <Section />
                  </div>
                </Activity>
              )
            })}
          </section>
        </div>
      </div>
    </div>
  )
}

function SettingsNav({
  items,
  active,
}: {
  items: readonly SettingsNavItem[]
  active: SettingsSection
}) {
  const at = items.findIndex((item) => item.id === active)
  return (
    <nav aria-label="Secciones de ajustes" className="settings-nav">
      <ul style={{ '--at': at } as CSSProperties}>
        {items.map(({ id, label, icon: Icon }) => (
          <li key={id}>
            <Link
              to="/settings"
              search={{ seccion: id }}
              viewTransition={false}
              resetScroll={false}
              aria-current={id === active ? 'page' : undefined}
              className="settings-nav-item"
            >
              <Icon aria-hidden="true" className="settings-nav-icon" />
              <span className="min-w-0 flex-1">{label}</span>
              <ChevronRight aria-hidden="true" className="settings-nav-chevron" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
