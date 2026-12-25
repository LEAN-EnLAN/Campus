import { useNavigate, useRouterState } from '@tanstack/react-router'
import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react'

import { ArtIcon, type ArtIconName } from '@/components/art/icon'
import { APP_KEYS, isCurrentSection, NAV } from '@/components/nav-model'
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

/**
 * CAP-SEARCH-001 — find a materia, task, resource or (with a Vault) note by
 * partial text, and get anywhere in Campus without the mouse.
 *
 * With nothing typed it offers where a student usually goes next: what is coming,
 * what they are taking, every section. Typed, it finds; and whatever was typed can
 * become a new date or a question, so the box never ends in "nothing found".
 *
 * A combobox, wired the way the ARIA pattern says: the input keeps focus and owns
 * `aria-activedescendant`, so arrow keys move the highlight without ever moving
 * focus into the list. Results are grouped by type (`role="group"` inside the
 * listbox, each named by its heading); the arrow keys walk straight across
 * groups. The part of each result that matched is marked, accents or not.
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
  '/vault': ['apuntes', 'carpetas', 'escribir'],
  '/calendar': ['agenda', 'fechas', 'semana'],
  '/library': ['links', 'archivos', 'pdf', 'fotocopias'],
  '/settings': ['configuracion', 'opciones'],
}
const SETTING_ALSO: Record<string, string[]> = {
  estudio: ['tu semana', 'horarios', 'trabajo', 'viaje'],
  apariencia: ['modo oscuro', 'tema', 'color'],
  asistente: ['claude', 'codex', 'dictado', 'voz'],
  cuenta: ['exportar', 'backup', 'privacidad', 'carpeta', 'espacio'],
}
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

export function SearchPalette({
  open,
  onOpenChange,
  subjects,
  items,
  resources,
  prerequisitesKnown,
  onCapture,
  onAsk,
}: {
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
}) {
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const restoreFocusTo = useRef<HTMLElement | null>(null)

  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  // Notes come from the shared note index (built once per session, queried in
  // memory); without a Vault there is no such thing and nothing about notes shows.
  const notes = useNoteSearch(open)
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

  useEffect(() => {
    if (!open) return
    restoreFocusTo.current = document.activeElement as HTMLElement | null
    setQuery('')
    setActive(0)
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.clearTimeout(timer)
      document.body.style.overflow = overflow
      restoreFocusTo.current?.focus()
    }
  }, [open])

  useEffect(() => setActive(0), [query])
  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView?.({ block: 'nearest' })
  }, [active])

  if (!open) return null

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
  const capture: Row[] = onCapture
    ? [
        {
          id: 'agregar',
          icon: 'agregar',
          title: 'Agregar una fecha',
          keys: '⌘N',
          run: () => onCapture(''),
        },
      ]
    : []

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
        rows: [...places.filter((row) => !isCurrentSection(pathname, row.id)), ...capture],
      },
    ]
  }

  function matches(): Section[] {
    const registry = new CommandRegistry()
    const settings: Row[] = settingsNav({ hasAccount: false }).map(({ id, label }) => ({
      id: `ajustes-${id}`,
      icon: 'ajustes',
      title: label,
      detail: 'Ajustes',
      run: () => void navigate({ to: '/settings', search: { seccion: id } }),
    }))
    const all = new Map([...places, ...capture, ...settings].map((row) => [row.id, row]))
    for (const { id, title, run } of all.values()) {
      const keywords = ALSO[id] ?? SETTING_ALSO[id.replace('ajustes-', '')]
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

    const words: Section = { id: 'words', label: 'Con lo que escribiste', rows: [] }
    let dated = false
    if (onCapture && typed.length > 2) {
      const heard = parseCapture(typed, localDay(new Date().toISOString()), subjects)
      dated = heard.day !== null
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
        dated = true
      } else words.rows.push(question)
    }
    const list = named ? [goTo, ...results] : [...results, goTo]
    // A date or a question says what it wants: that goes first.
    return dated ? [words, ...list] : [...list, words]
  }

  function choose(row: Row | undefined) {
    if (!row) return
    onOpenChange(false)
    row.run()
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (event.key === 'Escape') onOpenChange(false)
    else if (event.key === 'Enter') choose(rows[active])
    else if (step) setActive((i) => (i + step + rows.length) % Math.max(1, rows.length))
    // The field is the only stop in here, so Tab has nowhere to go.
    else if (event.key !== 'Tab') return
    event.preventDefault()
  }

  return (
    <div className="palette-place">
      <div aria-hidden="true" className="palette-scrim" onClick={() => onOpenChange(false)} />

      <div role="dialog" aria-modal="true" aria-label="Buscar en Campus" className="palette">
        <div className="palette-field">
          <ArtIcon name="buscar" />
          <input
            data-bare
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={rows.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={rows.length > 0 ? `${listId}-option-${active}` : undefined}
            aria-label={
              notes.available
                ? 'Buscar materias, entregas, material y notas'
                : 'Buscar materias, entregas y material'
            }
            placeholder={
              notes.available
                ? 'Buscar materias, entregas, material, notas…'
                : 'Buscar materias, entregas, material…'
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            autoComplete="off"
            spellCheck={false}
          />
        </div>

        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label="Resultados"
          className="palette-list"
        >
          {sections.map((section) => {
            const headingId = `${listId}-group-${section.id}`
            return (
              <div key={section.id} role="group" aria-labelledby={headingId}>
                <div id={headingId} className="palette-heading">
                  <span>{section.label}</span>{' '}
                  {section.count ? <span>{section.count}</span> : null}
                </div>
                {section.rows.map((row) => {
                  const index = rows.indexOf(row)
                  return (
                    // The option IS the row. A `role="option"` must not contain a
                    // focusable control — that is axe's `nested-interactive`, and it
                    // is right: focus stays on the input, which owns the selection
                    // via aria-activedescendant. Mouse handlers on a non-focusable
                    // element are correct for this pattern; the keyboard path is
                    // the input's.
                    <div
                      key={row.id}
                      id={`${listId}-option-${index}`}
                      role="option"
                      aria-selected={index === active}
                      onPointerMove={() => setActive(index)}
                      onClick={() => choose(row)}
                      className="palette-row"
                    >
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
          })}
        </div>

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
      </div>
    </div>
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
  const range = matchRange(text, query)
  if (!range) return text
  return (
    <Fragment>
      {text.slice(0, range.start)}
      <mark>{text.slice(range.start, range.end)}</mark>
      {text.slice(range.end)}
    </Fragment>
  )
}
