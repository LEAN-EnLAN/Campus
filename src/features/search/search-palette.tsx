import { useNavigate, useRouterState } from '@tanstack/react-router'
import { Fragment, useMemo, useState } from 'react'

import { ArtIcon, type ArtIconName } from '@/components/art/icon'
import { APP_KEYS, isCurrentSection, NAV } from '@/components/nav-model'
import { Palette } from '@/components/ui/palette'
import { parseCapture } from '@/domain/capture-intake'
import { relativeDayLabel } from '@/domain/course-summary'
import {
  groupResults,
  localDay,
  matchRange,
  noteResults,
  search,
  type SearchGroup,
  type SearchResult,
  type SearchResultKind,
} from '@/domain/search'
import type { AcademicItem, Resource, SubjectView } from '@/domain/types'
import { settingsNav } from '@/features/settings/settings-sections'
import { CommandRegistry, type CommandContext } from '@/lib/commands/registry'
import { useNoteSearch } from '@/lib/knowledge/use-note-search'
import { ACCENTS, type ThemePreference } from '@/lib/theme/theme'
import { useTheme } from '@/lib/theme/theme-context'

import { nearest } from './near'

/**
 * CAP-SEARCH-001 — find a materia, task, resource or (with a Vault) note by
 * partial text, and get anywhere in Campus without the mouse.
 *
 * With nothing typed it offers where a student usually goes next: what is coming,
 * what they are taking, every section. Typed, it finds; and whatever was typed can
 * become a new date or a question, so the box never ends in "nothing found".
 *
 * Results are grouped by type (`role="group"` inside the listbox, each named by its
 * heading); the arrow keys walk straight across groups. The part of each result that
 * matched is marked, accents or not. A word with a slip in it ("analsis") finds nothing
 * by itself, so the nearest names are offered instead (`near.ts`).
 */

const ICON: Record<SearchResultKind, ArtIconName> = {
  subject: 'materias',
  item: 'calendario',
  resource: 'material',
  note: 'notas',
}

/** What a student may call each section besides its name. */
const ALSO: Record<string, string[]> = {
  '/today': ['inicio', 'plan de hoy'],
  '/finales': ['mesas', 'rendir', 'examenes'],
  '/plan': ['correlativas', 'plan de estudios', 'simular'],
  '/courses': ['cursada', 'cursando'],
  '/aprender': ['clase', 'profesor', 'ensenar', 'explicar', 'repasar', 'entender'],
  '/vault': ['apuntes', 'carpetas', 'escribir'],
  '/calendar': ['agenda', 'fechas', 'semana'],
  '/library': ['links', 'archivos', 'pdf', 'fotocopias'],
  '/settings': ['configuracion', 'opciones'],
  agregar: ['nueva', 'anotar', 'entrega', 'parcial'],
  agente: ['asistente', 'preguntar', 'claude', 'chat'],
}
const SETTING_ALSO: Record<string, string[]> = {
  estudio: ['tu semana', 'horarios', 'trabajo', 'viaje', 'noche', 'sol', 'luna'],
  apariencia: ['tema', 'color'],
  asistente: ['claude', 'codex', 'dictado', 'voz', 'proveedores', 'modelos', 'clave', 'api'],
  cuenta: ['exportar', 'backup', 'privacidad', 'carpeta', 'espacio'],
}
const THEMES: { value: ThemePreference; title: string; also: string[] }[] = [
  { value: 'dark', title: 'Tema oscuro', also: ['modo oscuro', 'modo noche', 'dark'] },
  { value: 'light', title: 'Tema claro', also: ['modo claro', 'modo dia', 'light'] },
  { value: 'system', title: 'Tema del sistema', also: ['modo del sistema', 'automatico'] },
]
// The registry's commands may depend on the workspace; these never do.
const ANYWHERE: CommandContext = {
  activeNotePath: null,
  activeCourseId: null,
  paneCount: 0,
  sidebarOpen: false,
}

/** One line of the list, whatever it leads to. */
interface Row {
  id: string
  icon: ArtIconName
  title: string
  detail?: string | null
  /** Other words it is found by. */
  also?: string[]
  keys?: string
  run: () => void
}
interface Section {
  id: string
  label: string
  /** Shown next to the name when these are matches, not suggestions. */
  count?: number
  rows: Row[]
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  subjects: readonly SubjectView[]
  items: readonly AcademicItem[]
  resources: readonly Resource[]
  /** Whether the plan's correlativas are known; unknown ones never read as "Disponible". */
  prerequisitesKnown: boolean
  /** Opens Agregar, with what was typed when there is something. */
  onCapture?: (text: string) => void
  /** Hands the agent what was typed; absent where nobody answers. */
  onAsk?: (text: string) => void
  /** Opens the agent with nothing asked yet. */
  onAssistant?: () => void
  /** Ajustes names its last section by it: "Cuenta", or where the files are. */
  hasAccount?: boolean
}

export function SearchPalette({ open, ...props }: Props) {
  return open ? <Search {...props} /> : null
}

function Search({
  onOpenChange,
  subjects,
  items,
  resources,
  prerequisitesKnown,
  onCapture,
  onAsk,
  onAssistant,
  hasAccount = false,
}: Omit<Props, 'open'>) {
  const navigate = useNavigate()
  const { setPreference, setAccentHue } = useTheme()
  const pathname = useRouterState({ select: (state) => state.location.pathname })

  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  // Notes come from the shared note index (built once per session, queried in
  // memory); without a Vault there is no such thing and nothing about notes shows.
  const notes = useNoteSearch(true)
  const typed = query.trim()

  const found = useMemo(
    () =>
      typed.length < 2
        ? []
        : groupResults([
            ...search({ subjects, items, resources, prerequisitesKnown }, typed, 40),
            ...noteResults(notes.search(typed)),
          ]),
    [typed, subjects, items, resources, prerequisitesKnown, notes.search],
  )

  function openResult(result: Pick<SearchResult, 'kind' | 'id' | 'subjectId' | 'date'>) {
    if (result.kind === 'subject') {
      void navigate({ to: '/courses/$courseId', params: { courseId: result.id } })
    } else if (result.kind === 'note') {
      void navigate({ to: '/vault', search: { note: result.id } })
    } else if (result.kind === 'item') {
      // Land on the day of the entrega, not on "this month".
      void navigate({ to: '/calendar', search: result.date ? { date: result.date } : {} })
    } else if (result.subjectId) {
      void navigate({ to: '/courses/$courseId', params: { courseId: result.subjectId } })
    } else {
      void navigate({ to: '/library' })
    }
  }

  const places: Row[] = NAV.map((item, index) => ({
    id: item.to,
    icon: item.icon,
    title: item.label,
    keys: APP_KEYS ? `⌘${index + 1}` : undefined,
    run: () => void navigate({ to: item.to }),
  }))
  // The same three things the dock at the foot of the rail does, minus this box.
  const actions: Row[] = [
    ...(onCapture
      ? [
          {
            id: 'agregar',
            icon: 'agregar' as const,
            title: 'Agregar una fecha',
            keys: '⌘N',
            run: () => onCapture(''),
          },
        ]
      : []),
    ...(onAssistant
      ? [
          {
            id: 'agente',
            icon: 'agente' as const,
            title: 'Hablar con el agente',
            keys: '⌘J',
            run: onAssistant,
          },
        ]
      : []),
  ]
  const settings: Row[] = settingsNav({ hasAccount }).map(({ id, label }) => ({
    id: `ajustes-${id}`,
    icon: 'ajustes',
    title: label,
    detail: 'Ajustes',
    run: () => void navigate({ to: '/settings', search: { seccion: id } }),
  }))

  // Found by name, never suggested: what Ajustes does in two more taps.
  const looks: Row[] = [
    ...THEMES.map(({ value, title, also }) => ({
      id: `tema-${value}`,
      icon: 'ajustes' as const,
      title,
      also,
      run: () => setPreference(value),
    })),
    ...ACCENTS.map(({ id, label, hue }) => ({
      id: `color-${id}`,
      icon: 'ajustes' as const,
      title: `Color ${label.toLowerCase()}`,
      also: [`acento ${label}`, `tema ${label}`],
      run: () => setAccentHue(hue),
    })),
  ]

  const sections = (typed === '' ? suggestions() : matches()).filter((s) => s.rows.length > 0)
  const rows = sections.flatMap((section) => section.rows)

  function suggestions(): Section[] {
    const today = localDay(new Date().toISOString())
    const soon = items
      .flatMap((item) => {
        const when = item.dueAt ?? item.startsAt
        const day = when && item.status === 'open' ? localDay(when) : ''
        return day >= today ? [{ item, day }] : []
      })
      .sort((a, b) => a.day.localeCompare(b.day))
    return [
      {
        id: 'soon',
        label: 'Lo próximo',
        rows: soon.slice(0, 3).map(({ item, day }) => ({
          id: item.id,
          icon: 'calendario',
          title: item.title,
          detail: relativeDayLabel(daysBetween(today, day)),
          run: () => openResult({ kind: 'item', id: item.id, date: day }),
        })),
      },
      {
        id: 'taking',
        label: 'Cursando',
        rows: subjects
          .filter((subject) => subject.status === 'in_progress')
          .slice(0, 6)
          .map((subject) => ({
            id: subject.id,
            icon: 'materias',
            title: subject.name,
            run: () => openResult({ kind: 'subject', id: subject.id }),
          })),
      },
      {
        id: 'places',
        label: 'Ir a',
        rows: [
          ...actions,
          ...places.filter(
            // Each section of Ajustes is right below, by its own name.
            (row) => row.id !== '/settings' && !isCurrentSection(pathname, row.id),
          ),
        ],
      },
      {
        id: 'settings',
        label: 'Ajustes',
        rows: settings.map((row) => ({ ...row, detail: null })),
      },
    ]
  }

  function matches(): Section[] {
    const registry = new CommandRegistry()
    const all = new Map(
      [...places, ...actions, ...settings, ...looks].map((row) => [row.id, row]),
    )
    for (const { id, title, also, run } of all.values()) {
      const keywords = also ?? ALSO[id] ?? SETTING_ALSO[id.replace('ajustes-', '')]
      registry.register({ id, label: title, keywords, run })
    }
    const going = registry.find(typed, ANYWHERE).slice(0, 5)
    const named = going[0] && matchRange(going[0].label, typed)?.start === 0
    const goTo: Section = {
      id: 'places',
      label: 'Ir a',
      rows: going.map((c) => all.get(c.id)!),
    }

    const results: Section[] = found.map((group) => ({
      id: group.kind,
      label: group.label,
      count: group.results.length,
      rows: group.results.map((result) => ({
        id: result.id,
        icon: ICON[result.kind],
        title: result.title,
        detail: result.subtitle,
        run: () => openResult(result),
      })),
    }))

    // Nothing by that name: the slip of a finger, before giving up.
    const near: Section = { id: 'near', label: '¿Quisiste decir?', rows: [] }
    if (found.length === 0 && going.length === 0)
      near.rows = nearest(
        typed,
        [
          ...subjects.map((subject) => ({
            id: subject.id,
            icon: 'materias' as const,
            title: subject.name,
            run: () => openResult({ kind: 'subject', id: subject.id }),
          })),
          ...places,
          ...settings,
        ],
        (row) => row.title,
      )

    const words: Section = { id: 'words', label: 'Con lo que escribiste', rows: [] }
    let first = false
    if (onCapture && typed.length > 2) {
      const heard = parseCapture(typed, localDay(new Date().toISOString()), subjects)
      // "Análisis 2" is that subject before it is a new date about it.
      first = heard.day !== null && !found.some((group) => group.kind === 'subject')
      words.rows.push({
        id: 'capture',
        icon: 'agregar',
        title: `Agregar “${heard.title || typed}”`,
        detail: [
          heard.subject?.name,
          heard.day
            ? relativeDayLabel(daysBetween(localDay(new Date().toISOString()), heard.day))
            : null,
          heard.time,
        ]
          .filter(Boolean)
          .join(' · '),
        run: () => onCapture(typed),
      })
    }
    if (onAsk && typed.length > 2) {
      const question: Row = {
        id: 'ask',
        icon: 'agente',
        title: `Preguntar “${typed}”`,
        run: () => onAsk(typed),
      }
      if (/^¿|\?$/.test(typed)) {
        words.rows.unshift(question)
        first = true
      } else words.rows.push(question)
    }
    const list = named ? [goTo, ...results] : [...results, goTo, near]
    // A date or a question says what it wants: that goes first.
    return first ? [words, ...list] : [...list, words]
  }

  function choose(row: Row | undefined) {
    if (!row) return
    onOpenChange(false)
    row.run()
  }

  return (
    <Palette
      name="Buscar en Campus"
      label={
        notes.available
          ? 'Buscar materias, entregas, material y notas'
          : 'Buscar materias, entregas y material'
      }
      placeholder={
        notes.available
          ? 'Buscar materias, entregas, material, notas…'
          : 'Buscar materias, entregas, material…'
      }
      query={query}
      onQuery={(next) => {
        setQuery(next)
        setActive(0)
      }}
      count={rows.length}
      active={active}
      onActive={setActive}
      onChoose={(index) => choose(rows[index])}
      onClose={() => onOpenChange(false)}
      foot={
        <div className="palette-foot">
          <p aria-live="polite">
            {found.length > 0
              ? summary(found)
              : typed !== '' && rows.length === 0
                ? `No encontramos nada con "${typed}".`
                : null}
          </p>
          <span aria-hidden="true">
            <kbd>↑</kbd>
            <kbd>↓</kbd> moverte <kbd>↵</kbd> abrir <kbd>esc</kbd> cerrar
          </span>
        </div>
      }
    >
      {(option) =>
        sections.map((section) => {
          const headingId = `palette-group-${section.id}`
          return (
            <div key={section.id} role="group" aria-labelledby={headingId}>
              <div id={headingId} className="palette-heading">
                <span>{section.label}</span>{' '}
                {section.count ? <span>{section.count}</span> : null}
              </div>
              {section.rows.map((row) => {
                const index = rows.indexOf(row)
                return (
                  <div key={row.id} {...option(index)}>
                    <ArtIcon name={row.icon} active={index === active} />
                    <span className="palette-title">
                      <Highlighted text={row.title} query={query} />
                    </span>
                    {row.detail ? (
                      <span className="palette-detail">
                        <Highlighted text={row.detail} query={query} />
                      </span>
                    ) : null}
                    {row.keys ? <kbd aria-hidden="true">{row.keys}</kbd> : null}
                  </div>
                )
              })}
            </div>
          )
        })
      }
    </Palette>
  )
}

const DAY = 86_400_000
/** Whole days between two `YYYY-MM-DD`. */
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00Z`) - Date.parse(`${from}T12:00Z`)) / DAY)

/** "5 resultados: Materias 2, Material 3." — the counts, said once for screen readers too. */
function summary(groups: readonly SearchGroup[]): string {
  const total = groups.reduce((n, group) => n + group.results.length, 0)
  const parts = groups.map((group) => `${group.label} ${group.results.length}`)
  return `${total} resultado${total === 1 ? '' : 's'}: ${parts.join(', ')}.`
}

/** The text with the part that matched the query marked — accents or not. */
function Highlighted({ text, query }: { text: string; query: string }) {
  // Said another way ("física 2" for Física II), its first word is still there.
  const word = query.trim().split(/\s+/)[0]!
  const range = matchRange(text, query) ?? (word.length > 2 ? matchRange(text, word) : null)
  if (!range) return text
  return (
    <Fragment>
      {text.slice(0, range.start)}
      <mark>{text.slice(range.start, range.end)}</mark>
      {text.slice(range.end)}
    </Fragment>
  )
}
