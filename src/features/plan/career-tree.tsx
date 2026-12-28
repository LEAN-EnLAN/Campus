import { Check, X as Cross } from 'lucide-react'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react'

import { statusLabel } from '@/components/academic-status'
import type { SubjectStatus, SubjectView, YearGroup } from '@/domain/types'

import { subjectIcon } from './subject-icon'
import { SubjectCard } from './subject-card'
import { layoutTree, walk } from './tree-layout'

const isDone = (s: SubjectView) => s.status === 'passed' || s.status === 'equivalent'

/** How much of the ring round a disc is filled: the same story as the status glyph. */
const RING: Record<SubjectStatus, number> = {
  pending: 0,
  blocked: 0,
  available: 0,
  in_progress: 50,
  regularized: 75,
  passed: 100,
  equivalent: 100,
  failed: 0,
}

/** What the student is only imagining (`use-plan-simulation`), when they are. */
export interface Imagined {
  changed: ReadonlySet<string>
  opened: ReadonlySet<string>
  onPick: (subject: SubjectView) => void
}

/**
 * The carrera as a skill tree: a column per year, a line from each subject to what it
 * opens. Picking one lights the whole way to it and everything that hangs from it, and
 * its card floats over the tree, which never moves.
 */
export function CareerTree({
  byYear,
  subjectById,
  prerequisitesKnown,
  imagined,
}: {
  byYear: readonly YearGroup[]
  subjectById: ReadonlyMap<string, SubjectView>
  prerequisitesKnown: boolean
  imagined?: Imagined | undefined
}) {
  const [chosen, setChosen] = useState<string | null>(null)
  const map = useRef<HTMLDivElement>(null)
  // Statuses change without moving anything: the drawing depends on the plan alone.
  const shape = byYear
    .flatMap((g) =>
      g.subjects.map((s) => `${s.id}<${s.requirements.map((r) => r.curriculumSubjectId)}`),
    )
    .join()
  const tree = useMemo(() => layoutTree(byYear), [shape])
  const picked = imagined ? null : chosen
  const subject = picked ? (subjectById.get(picked) ?? null) : null
  const opened = useOpened(byYear, imagined?.opened)

  const way = useMemo(() => {
    if (!picked) return null
    const after = new Map<string, string[]>()
    const before = new Map<string, string[]>()
    for (const { from, to } of tree.edges) {
      after.set(from, [...(after.get(from) ?? []), to])
      before.set(to, [...(before.get(to) ?? []), from])
    }
    return { needs: walk(picked, before), opens: walk(picked, after) }
  }, [picked, tree])

  const column = subject ? byYear.findIndex((g) => g.yearLevel === subject.yearLevel) : -1
  // The card goes over what matters least: across from the subject, and at the end of
  // that side with fewer of its neighbours.
  const side = column >= byYear.length - 2 ? 'left' : 'right'
  const near = subject
    ? tree.edges
        .flatMap(({ from, to }) => (from === picked ? [to] : to === picked ? [from] : []))
        .map((id) => tree.at.get(id)!)
        .filter(({ x }) => (side === 'left' ? x < 50 : x > 60))
    : []
  const above = near.filter(({ y }) => y < tree.height / 2).length
  const end = above > near.length - above ? 'bottom' : 'top'

  const node = (id: string) =>
    map.current?.querySelector<HTMLButtonElement>(`[data-subject="${CSS.escape(id)}"]`)

  function close() {
    if (picked) node(picked)?.focus({ preventScroll: true })
    setChosen(null)
  }

  /** The arrows go up and down a year, and across to the nearest of the next one. */
  function onKeyDown(event: KeyboardEvent, id: string, c: number) {
    const by = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[
      event.key
    ]
    if (!by) return
    event.preventDefault()
    const [across, along] = by as [number, number]
    const order = tree.order[c + across]
    if (!order) return
    const y = tree.at.get(id)!.y
    const next = across
      ? [...order].sort(
          (a, b) => Math.abs(tree.at.get(a)!.y - y) - Math.abs(tree.at.get(b)!.y - y),
        )[0]
      : order[order.indexOf(id) + along]
    if (next) node(next)?.focus()
  }

  const lit = (from: string, to: string) =>
    way !== null &&
    ((way.needs.has(from) && (to === picked || way.needs.has(to))) ||
      (way.opens.has(to) && (from === picked || way.opens.has(from))))

  return (
    <div
      className="tree"
      data-picked={subject ? '' : undefined}
      data-imagining={imagined ? '' : undefined}
      style={{ '--tree-height': `${tree.height}px`, '--years': byYear.length } as CSSProperties}
    >
      <div className="tree-scroll">
        <div
          ref={map}
          className="tree-map"
          onClick={(event) => {
            if (!(event.target as Element).closest('button')) setChosen(null)
          }}
        >
          <Lines height={tree.height} className="tree-lines">
            {tree.edges.map(({ from, to, path }) => {
              const source = subjectById.get(from)
              return (
                <path
                  key={`${from}>${to}`}
                  d={path}
                  data-open={source && isDone(source) ? '' : undefined}
                />
              )
            })}
          </Lines>
          {picked ? (
            // Light leaves the subject and spreads: a circle that grows from it.
            <Lines
              key={picked}
              height={tree.height}
              className="tree-lines tree-light"
              from={tree.at.get(picked)}
            >
              {tree.edges
                .filter(({ from, to }) => lit(from, to))
                .map(({ from, to, path }) => (
                  <path
                    key={`${from}>${to}`}
                    d={path}
                    data-direct={from === picked || to === picked ? '' : undefined}
                  />
                ))}
            </Lines>
          ) : null}

          {byYear.map((group, c) => (
            <section key={group.yearLevel} aria-labelledby={`year-${group.yearLevel}`}>
              <h2 id={`year-${group.yearLevel}`}>
                {group.yearLevel}°<span className="sr-only"> año,</span>
                <small>
                  {group.subjects.filter(isDone).length}
                  <span aria-hidden="true">/</span>
                  <span className="sr-only"> de </span>
                  {group.subjects.length}
                </small>
              </h2>
              <ul>
                {tree.order[c]!.map((id, i) => {
                  const s = subjectById.get(id)
                  if (!s) return null
                  const relation =
                    id === picked
                      ? 'self'
                      : way?.needs.has(id)
                        ? 'needs'
                        : way?.opens.has(id)
                          ? 'opens'
                          : undefined
                  const Icon = subjectIcon(s.name)
                  const changed = imagined?.changed.has(id) ?? false
                  // One they imagine losing may close itself: a tap still brings it back.
                  const shut = imagined !== undefined && s.status === 'blocked' && !changed
                  return (
                    <li
                      key={id}
                      style={
                        {
                          '--y': `${tree.at.get(id)!.y}px`,
                          '--turn': c * 3 + i,
                          // How far the light has to come.
                          '--far': column < 0 ? 0 : Math.abs(c - column),
                        } as CSSProperties
                      }
                    >
                      <button
                        type="button"
                        className="tree-node"
                        data-subject={id}
                        data-status={s.status}
                        data-relation={relation}
                        data-opened={opened.has(id) ? '' : undefined}
                        data-imagined={changed ? '' : undefined}
                        aria-pressed={imagined ? changed : picked === id}
                        aria-disabled={shut || undefined}
                        onKeyDown={(event) => onKeyDown(event, id, c)}
                        onClick={(event) => {
                          if (!imagined) return setChosen(picked === id ? null : id)
                          if (shut) return refuse(event.currentTarget)
                          imagined.onPick(s)
                        }}
                      >
                        <span className="tree-disc">
                          <svg viewBox="0 0 48 48" aria-hidden="true" className="tree-ring">
                            <circle cx="24" cy="24" r="22.5" />
                            {/* A round end draws a dot even with no length: at zero it is hidden. */}
                            <circle
                              data-empty={RING[s.status] === 0 || undefined}
                              cx="24"
                              cy="24"
                              r="22.5"
                              pathLength="100"
                              strokeDasharray="100 100"
                              strokeDashoffset={100 - RING[s.status]}
                            />
                          </svg>
                          <Icon aria-hidden="true" />
                          {isDone(s) || s.status === 'failed' ? (
                            <span className="tree-badge">
                              {isDone(s) ? (
                                <Check aria-hidden="true" />
                              ) : (
                                <Cross aria-hidden="true" />
                              )}
                            </span>
                          ) : null}
                        </span>
                        <span className="tree-name">{s.name}</span>
                        <span className="sr-only">
                          , {statusLabel(s.status)}
                          {relation === 'needs'
                            ? ', la pide'
                            : relation === 'opens'
                              ? ', la abre'
                              : ''}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>

      {subject ? (
        <div key={side + end} className="tree-card" data-side={side} data-end={end}>
          <SubjectCard
            subject={subject}
            subjectById={subjectById}
            prerequisitesKnown={prerequisitesKnown}
            onPick={setChosen}
            onClose={close}
          />
        </div>
      ) : null}
    </div>
  )
}

function Lines({
  height,
  className,
  from,
  children,
}: {
  height: number
  className: string
  from?: { x: number; y: number } | undefined
  children: ReactNode
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox={`0 0 100 ${Math.max(1, height)}`}
      preserveAspectRatio="none"
      style={
        from ? ({ '--x': `${from.x}%`, '--y': `${from.y}px` } as CSSProperties) : undefined
      }
    >
      {children}
    </svg>
  )
}

/** What can be taken now and could not a moment ago. */
function useOpened(
  byYear: readonly YearGroup[],
  imagined: ReadonlySet<string> | undefined,
): ReadonlySet<string> {
  const before = useRef<ReadonlyMap<string, SubjectStatus> | null>(null)
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    // A simulation says it itself; coming out of one opens nothing.
    if (imagined) {
      before.current = null
      return setOpened(new Set())
    }
    const now = new Map(byYear.flatMap((g) => g.subjects.map((s) => [s.id, s.status])))
    const was = before.current
    before.current = now
    if (!was) return
    const fresh = [...now].filter(
      ([id, status]) => status === 'available' && was.get(id) === 'blocked',
    )
    if (fresh.length > 0) setOpened(new Set(fresh.map(([id]) => id)))
  }, [byYear, imagined])
  return imagined ?? opened
}

/** Not yet: it shakes its head. */
function refuse(element: HTMLElement) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  element.animate?.(
    { translate: ['0', '-4px', '4px', '-3px', '2px', '0'] },
    { duration: 320, easing: 'ease-out' },
  )
}
