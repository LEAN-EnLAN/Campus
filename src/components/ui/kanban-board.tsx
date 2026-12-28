import { AnimatePresence, motion, useMotionValue, useReducedMotion } from 'framer-motion'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'

import { cn } from '@/lib/utils'

/**
 * A pointer-and-keyboard Kanban board.
 *
 * The cards are yours: this owns dragging, hit testing, announcements and the
 * horizontal rail, and renders whatever `renderCard` returns. It stores no
 * order of its own — `columns` is the truth on every render, and `onMove` is
 * how you change it.
 */

export interface KanbanCard {
  id: string
}

export interface KanbanColumn<T extends KanbanCard> {
  id: string
  name: string
  /** Shown next to the name. */
  count?: number
  /** Rendered instead of cards when the column is empty. */
  empty?: ReactNode
  /** When false, cards cannot be dropped here and the column says why. */
  droppable?: boolean
  cards: T[]
}

export interface KanbanBoardProps<T extends KanbanCard> {
  columns: KanbanColumn<T>[]
  renderCard: (card: T) => ReactNode
  /**
   * Fires once per completed move.
   *
   * It cannot refuse one: the board never holds its own order, so the way to
   * reject a move is to not apply it to `columns` — the next render puts the
   * card back. A column that should never accept a card marks itself
   * `droppable: false` instead, which the drag can see and refuse before the
   * card is ever dropped.
   */
  onMove?: (move: { cardId: string; from: string; to: string; index: number }) => void
  label?: string
  className?: string
}

/** A finger that stays this long picks the card up; one that moves first is scrolling. */
const HOLD_MS = 220
/** How far a finger may tremble while it waits, in px. */
const HOLD_SLOP = 8
/** How close to the edge of the track the pointer must get before it scrolls. */
const EDGE_SCROLL_ZONE = 72
/** Pixels per frame at the very edge. */
const EDGE_SCROLL_SPEED = 14

/**
 * Where a card would land, precomputed at drag start.
 *
 * `mids` holds the vertical midpoint of every card in the column AS IF the
 * dragged card were already gone and the gap it left had closed.
 */
interface ColumnSnapshot {
  id: string
  droppable: boolean
  top: number
  bottom: number
  left: number
  right: number
  mids: number[]
}

interface DragState {
  cardId: string
  from: string
  /** Pointer offset inside the card, so the card does not jump under the cursor. */
  grabX: number
  grabY: number
  width: number
  height: number
  /** Where the track was when the snapshots were taken: it scrolls under the card. */
  scrollLeft: number
  scrollY: number
  snapshots: ColumnSnapshot[]
}

interface DropTarget {
  column: string
  index: number
}

interface KeyboardState {
  cardId: string
  from: string
  fromIndex: number
  column: string
  index: number
}

export function KanbanBoard<T extends KanbanCard>({
  columns,
  renderCard,
  onMove,
  label = 'Tablero',
  className,
}: KanbanBoardProps<T>) {
  const reduceMotion = useReducedMotion()

  const trackRef = useRef<HTMLDivElement | null>(null)
  const cardRefs = useRef(new Map<string, HTMLElement>())
  const columnRefs = useRef(new Map<string, HTMLElement>())

  const [drag, setDrag] = useState<DragState | null>(null)
  const [target, setTarget] = useState<DropTarget | null>(null)
  /** The same, for the listeners: they outlive the render that added them. */
  const targetRef = useRef<DropTarget | null>(null)
  const [keyboard, setKeyboard] = useState<KeyboardState | null>(null)
  const [announcement, setAnnouncement] = useState('')

  const x = useMotionValue(0)
  const y = useMotionValue(0)

  const columnById = useMemo(() => {
    const map = new Map<string, KanbanColumn<T>>()
    for (const column of columns) map.set(column.id, column)
    return map
  }, [columns])

  const cardById = useMemo(() => {
    const map = new Map<string, { card: T; column: string; index: number }>()
    for (const column of columns)
      column.cards.forEach((card, index) =>
        map.set(card.id, { card, column: column.id, index }),
      )
    return map
  }, [columns])

  const draggedCard = drag ? (cardById.get(drag.cardId)?.card ?? null) : null

  // --- Hit testing -----------------------------------------------------------

  /**
   * Take the snapshot the whole drag will be decided against.
   *
   * Measuring live is the obvious implementation and it is the wrong one. The
   * placeholder that opens at the candidate slot pushes the cards below it
   * down, past the pointer; the next measurement therefore reads a different
   * slot; the placeholder moves; the cards come back up; the original slot wins
   * again. The card oscillates between two positions for as long as you hold
   * still. So we measure ONCE, with the dragged card removed and the gap it
   * left closed, and every decision for the rest of the drag reads that frozen
   * geometry.
   */
  const snapshot = useCallback(
    (cardId: string, fromColumn: string): ColumnSnapshot[] => {
      return columns.map((column) => {
        const element = columnRefs.current.get(column.id)
        const box = element?.getBoundingClientRect()
        const mids: number[] = []

        // How much everything below the dragged card shifts up once it leaves.
        const dragged = cardRefs.current.get(cardId)
        const collapse =
          column.id === fromColumn && dragged ? dragged.getBoundingClientRect().height : 0
        let passedDragged = false

        for (const card of column.cards) {
          if (card.id === cardId) {
            passedDragged = true
            continue
          }
          const node = cardRefs.current.get(card.id)
          if (!node) continue
          const rect = node.getBoundingClientRect()
          mids.push(rect.top + rect.height / 2 - (passedDragged ? collapse : 0))
        }

        return {
          id: column.id,
          droppable: column.droppable !== false,
          top: box?.top ?? 0,
          bottom: box?.bottom ?? 0,
          left: box?.left ?? 0,
          right: box?.right ?? 0,
          mids,
        }
      })
    },
    [columns],
  )

  const resolveTarget = useCallback(
    (state: DragState, pointerX: number, pointerY: number): DropTarget | null => {
      const clientX = pointerX + (trackRef.current?.scrollLeft ?? 0) - state.scrollLeft
      const clientY = pointerY + window.scrollY - state.scrollY
      const column =
        state.snapshots.find((s) => clientX >= s.left && clientX <= s.right) ??
        // Past either end of the track, hold the nearest column rather than
        // dropping the target entirely — the card has to land somewhere.
        state.snapshots.reduce<ColumnSnapshot | null>((best, s) => {
          if (!best) return s
          const d = Math.min(Math.abs(clientX - s.left), Math.abs(clientX - s.right))
          const bd = Math.min(Math.abs(clientX - best.left), Math.abs(clientX - best.right))
          return d < bd ? s : best
        }, null)

      if (!column || !column.droppable) return null

      let index = column.mids.length
      for (let i = 0; i < column.mids.length; i += 1) {
        if (clientY < column.mids[i]!) {
          index = i
          break
        }
      }

      return { column: column.id, index }
    },
    [],
  )

  // --- Pointer drag ----------------------------------------------------------

  const pickUp = useCallback(
    (event: { clientX: number; clientY: number }, cardId: string, fromColumn: string) => {
      const node = cardRefs.current.get(cardId)
      if (!node) return

      const rect = node.getBoundingClientRect()
      const state: DragState = {
        cardId,
        from: fromColumn,
        grabX: event.clientX - rect.left,
        grabY: event.clientY - rect.top,
        width: rect.width,
        height: rect.height,
        scrollLeft: trackRef.current?.scrollLeft ?? 0,
        scrollY: window.scrollY,
        snapshots: snapshot(cardId, fromColumn),
      }

      x.set(rect.left)
      y.set(rect.top)
      const first = resolveTarget(state, event.clientX, event.clientY)
      targetRef.current = first
      setDrag(state)
      setTarget(first)
      setKeyboard(null)
    },
    [resolveTarget, snapshot, x, y],
  )

  /** With a card in hand the finger moves the card, not the page. */
  const dragging = useRef(false)
  useEffect(() => {
    dragging.current = drag !== null
  }, [drag])
  const hold = useCallback((event: Event) => {
    if (dragging.current && event.cancelable) event.preventDefault()
  }, [])

  /** Ends the wait of a finger that has not picked anything up yet. */
  const stopWaiting = useRef<(() => void) | null>(null)
  useEffect(() => () => stopWaiting.current?.(), [])

  const beginDrag = useCallback(
    (event: ReactPointerEvent<HTMLElement>, cardId: string, fromColumn: string) => {
      // Left button only; let the browser have its context menu and its text
      // selection on everything else.
      if (event.button !== 0) return
      if (event.pointerType !== 'touch') {
        pickUp(event, cardId, fromColumn)
        return
      }
      // The cards cover the board: a finger that picked one up at once could never scroll.
      stopWaiting.current?.()
      const from = { clientX: event.clientX, clientY: event.clientY }
      // Picked up, the card leaves the page, and the touch goes on arriving at it alone.
      const { target } = event
      const letGo = () => {
        target.removeEventListener('touchmove', hold)
        window.removeEventListener('pointerup', letGo)
        window.removeEventListener('pointercancel', letGo)
      }
      target.addEventListener('touchmove', hold, { passive: false })
      window.addEventListener('pointerup', letGo)
      window.addEventListener('pointercancel', letGo)
      const timer = window.setTimeout(() => {
        stopWaiting.current?.()
        pickUp(from, cardId, fromColumn)
      }, HOLD_MS)
      const onMove = (move: PointerEvent) => {
        const far = Math.hypot(move.clientX - from.clientX, move.clientY - from.clientY)
        if (far > HOLD_SLOP) stopWaiting.current?.()
      }
      const stop = () => stopWaiting.current?.()
      stopWaiting.current = () => {
        window.clearTimeout(timer)
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', stop)
        window.removeEventListener('pointercancel', stop)
        stopWaiting.current = null
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', stop)
      window.addEventListener('pointercancel', stop)
    },
    [hold, pickUp],
  )

  // The listener is there from the start: a browser decides whether scrolling can be
  // stopped when the finger lands.
  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    track.addEventListener('touchmove', hold, { passive: false })
    track.addEventListener('contextmenu', hold)
    return () => {
      track.removeEventListener('touchmove', hold)
      track.removeEventListener('contextmenu', hold)
    }
  }, [hold])

  useEffect(() => {
    if (!drag) return

    let aimed = targetRef.current
    const aim = (next: DropTarget | null) => {
      if (next?.column === aimed?.column && next?.index === aimed?.index) return
      aimed = next
      targetRef.current = next
      setTarget(next)
    }

    let frame = 0
    let edgeVelocity = 0
    let pointer: { x: number; y: number } | null = null

    const step = () => {
      const track = trackRef.current
      if (track && pointer && edgeVelocity !== 0) {
        const before = track.scrollLeft
        track.scrollLeft += edgeVelocity
        // Another column is under the card now, without the pointer having moved.
        if (track.scrollLeft !== before) aim(resolveTarget(drag, pointer.x, pointer.y))
      }
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)

    const onPointerMove = (event: PointerEvent) => {
      x.set(event.clientX - drag.grabX)
      y.set(event.clientY - drag.grabY)
      pointer = { x: event.clientX, y: event.clientY }
      aim(resolveTarget(drag, event.clientX, event.clientY))

      const track = trackRef.current
      if (!track) return
      const box = track.getBoundingClientRect()
      if (event.clientX < box.left + EDGE_SCROLL_ZONE) {
        const depth = (box.left + EDGE_SCROLL_ZONE - event.clientX) / EDGE_SCROLL_ZONE
        edgeVelocity = -Math.ceil(depth * EDGE_SCROLL_SPEED)
      } else if (event.clientX > box.right - EDGE_SCROLL_ZONE) {
        const depth = (event.clientX - (box.right - EDGE_SCROLL_ZONE)) / EDGE_SCROLL_ZONE
        edgeVelocity = Math.ceil(depth * EDGE_SCROLL_SPEED)
      } else {
        edgeVelocity = 0
      }
    }

    const onPointerUp = () => {
      const target = aimed
      // A drop onto a non-droppable column resolves to no target at all, so the
      // card simply snaps back and nothing is reported.
      if (target && !(target.column === drag.from && isSameSlot(drag, target, cardById))) {
        onMove?.({
          cardId: drag.cardId,
          from: drag.from,
          to: target.column,
          index: target.index,
        })
      }
      setDrag(null)
      setTarget(null)
    }

    const onCancel = () => {
      setDrag(null)
      setTarget(null)
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onCancel)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onCancel)
    }
  }, [cardById, drag, onMove, resolveTarget, x, y])

  // --- Keyboard --------------------------------------------------------------

  /** Let go with the keyboard and on its way to its column: the focus goes with it. */
  const landing = useRef<KeyboardState | null>(null)

  const announce = useCallback((message: string) => {
    setAnnouncement(message)
  }, [])

  const dropKeyboard = useCallback(
    (state: KeyboardState) => {
      if (state.column !== state.from || state.index !== state.fromIndex) {
        onMove?.({
          cardId: state.cardId,
          from: state.from,
          to: state.column,
          index: state.index,
        })
      }
      landing.current = state
      setKeyboard(null)
      announce(
        `Soltada en ${columnById.get(state.column)?.name ?? state.column}, posición ${state.index + 1}.`,
      )
    },
    [announce, columnById, onMove],
  )

  const onCardKeyDown = useCallback(
    (
      event: React.KeyboardEvent<HTMLElement>,
      cardId: string,
      columnId: string,
      index: number,
    ) => {
      const pickUpKey = event.key === ' ' || event.key === 'Enter' || event.key === 'Spacebar'

      if (!keyboard) {
        if (!pickUpKey) return
        event.preventDefault()
        setKeyboard({ cardId, from: columnId, fromIndex: index, column: columnId, index })
        announce(
          `Agarraste la tarjeta. Usá las flechas para moverla, espacio para soltarla, escape para cancelar.`,
        )
        return
      }

      if (keyboard.cardId !== cardId) return

      if (pickUpKey) {
        event.preventDefault()
        dropKeyboard(keyboard)
        return
      }

      if (event.key === 'Escape') {
        event.preventDefault()
        landing.current = { ...keyboard, column: keyboard.from }
        setKeyboard(null)
        announce('Cancelado. La tarjeta volvió a su lugar.')
        return
      }

      const order = columns.map((c) => c.id)
      const current = order.indexOf(keyboard.column)

      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault()
        const size = sizeWithout(columnById.get(keyboard.column), keyboard.cardId)
        const next = clamp(keyboard.index + (event.key === 'ArrowDown' ? 1 : -1), 0, size)
        if (next === keyboard.index) return
        setKeyboard({ ...keyboard, index: next })
        announce(`Posición ${next + 1} de ${size + 1}.`)
        return
      }

      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        const direction = event.key === 'ArrowRight' ? 1 : -1

        // Skip past columns that refuse drops rather than parking the card on
        // one it can never be left in.
        let next = current + direction
        while (
          next >= 0 &&
          next < order.length &&
          columnById.get(order[next]!)?.droppable === false
        )
          next += direction
        if (next < 0 || next >= order.length) return

        const destination = columnById.get(order[next]!)
        const size = sizeWithout(destination, keyboard.cardId)
        const index = clamp(keyboard.index, 0, size)
        setKeyboard({ ...keyboard, column: order[next]!, index })
        announce(`${destination?.name ?? ''}, posición ${index + 1} de ${size + 1}.`)
      }
    },
    [announce, columnById, columns, dropKeyboard, keyboard],
  )

  /**
   * A move across columns re-mounts the card in its new parent, and a re-mounted
   * element is not the focused one any more: focus falls back to `<body>` and the next
   * arrow key goes nowhere. Put it back on the card, while it is carried and when it lands.
   */
  useEffect(() => {
    const carried = keyboard ?? landing.current
    if (!carried) return
    const lost = document.activeElement === null || document.activeElement === document.body
    if (keyboard || lost) {
      const node = cardRefs.current.get(carried.cardId)
      if (node && document.activeElement !== node) node.focus({ preventScroll: true })
      node?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    }
    if (!keyboard && cardById.get(carried.cardId)?.column === carried.column)
      landing.current = null
  }, [cardById, keyboard])

  // --- The horizontal rail ---------------------------------------------------

  const [rail, setRail] = useState({ ratio: 1, offset: 0 })
  const [fade, setFade] = useState({ start: false, end: false })
  const railRef = useRef<HTMLDivElement | null>(null)
  const railDragRef = useRef<{ startX: number; startScroll: number } | null>(null)

  const measureRail = useCallback(() => {
    const track = trackRef.current
    if (!track) return
    const { scrollLeft, scrollWidth, clientWidth } = track
    const ratio = scrollWidth > 0 ? clientWidth / scrollWidth : 1
    setRail({ ratio, offset: scrollWidth > 0 ? scrollLeft / scrollWidth : 0 })
    setFade({ start: scrollLeft > 1, end: scrollLeft + clientWidth < scrollWidth - 1 })
  }, [])

  useLayoutEffect(() => {
    measureRail()
    const track = trackRef.current
    if (!track) return
    const observer = new ResizeObserver(measureRail)
    observer.observe(track)
    for (const child of Array.from(track.children)) observer.observe(child)
    return () => observer.disconnect()
  }, [measureRail, columns])

  const onRailPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const track = trackRef.current
    if (!track) return
    event.currentTarget.setPointerCapture(event.pointerId)
    railDragRef.current = { startX: event.clientX, startScroll: track.scrollLeft }
  }

  const onRailPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const track = trackRef.current
    const state = railDragRef.current
    const railBox = railRef.current?.getBoundingClientRect()
    if (!track || !state || !railBox || railBox.width === 0) return
    const scale = track.scrollWidth / railBox.width
    track.scrollLeft = state.startScroll + (event.clientX - state.startX) * scale
  }

  const endRailDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    railDragRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId)
  }

  // --- Render ----------------------------------------------------------------

  const duration = reduceMotion ? 0 : 0.16
  const spring = reduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 520, damping: 38, mass: 0.7 }

  const active =
    keyboard ?? (drag && target ? { column: target.column, index: target.index } : null)
  const carriedId = keyboard?.cardId ?? drag?.cardId ?? null

  return (
    <div className={cn('relative flex flex-col gap-2', className)}>
      <div
        ref={trackRef}
        role="group"
        aria-label={label}
        onScroll={measureRail}
        className={cn(
          // The air around it is for the edges of the panes: what scrolls also clips.
          '-m-0.5 flex items-start gap-3 overflow-x-auto p-0.5',
          // The native scrollbar is hidden because the rail below replaces it.
          'mask-fade-x scrollbar-none',
        )}
        // Fade only on a side that still has content past it, so the mask is
        // information rather than decoration.
        style={{ '--fade-mask': maskFor(fade) } as CSSProperties}
      >
        {columns.map((column) => {
          const droppable = column.droppable !== false
          const isTarget = active?.column === column.id
          const cards = column.cards.filter((card) => card.id !== carriedId)
          const held = keyboard ? (cardById.get(keyboard.cardId)?.card ?? null) : null

          return (
            <section
              key={column.id}
              ref={(node) => {
                if (node) columnRefs.current.set(column.id, node)
                else columnRefs.current.delete(column.id)
              }}
              aria-label={column.name}
              data-over={(isTarget && droppable) || undefined}
              // Columns share the width when they fit and hold a floor when they do
              // not; `shrink-0` keeps the track scrollable once there are too many.
              className="board-column pane shrink-0 grow basis-64"
            >
              <header className="section-name px-4.5 pt-3 pb-1">
                <h3 className="text-ink truncate font-semibold">{column.name}</h3>
                {column.count !== undefined ? <span data-numeric>{column.count}</span> : null}
              </header>

              <div className="pane-rows">
                {cards.length === 0 && !isTarget ? (
                  <p className="text-ink-muted px-3.5 pt-1 pb-3 text-sm">
                    {column.empty ?? (droppable ? null : 'No se puede soltar acá.')}
                  </p>
                ) : null}

                {slots(cards, isTarget && droppable ? active.index : null, held).map((slot) =>
                  slot.kind === 'placeholder' ? (
                    <motion.div
                      key="kanban-placeholder"
                      layout
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: drag?.height ?? 0, opacity: 1 }}
                      transition={spring}
                      aria-hidden="true"
                      className="board-place"
                    />
                  ) : (
                    <motion.div
                      key={slot.card.id}
                      layout
                      layoutId={slot.card.id}
                      transition={spring}
                      ref={(node: HTMLElement | null) => {
                        if (node) cardRefs.current.set(slot.card.id, node)
                        else cardRefs.current.delete(slot.card.id)
                      }}
                      tabIndex={0}
                      role="button"
                      aria-roledescription="tarjeta arrastrable"
                      data-held={keyboard?.cardId === slot.card.id || undefined}
                      onPointerDown={(event) => beginDrag(event, slot.card.id, column.id)}
                      onKeyDown={(event) =>
                        onCardKeyDown(event, slot.card.id, column.id, slot.index)
                      }
                      onBlur={(event) => {
                        // Tab, or a click on something else, with a card in hand: put it back.
                        if (keyboard?.cardId === slot.card.id && event.relatedTarget)
                          setKeyboard(null)
                      }}
                      className="board-card"
                    >
                      {renderCard(slot.card)}
                    </motion.div>
                  ),
                )}
              </div>
            </section>
          )
        })}
      </div>

      {/*
        An always-visible rail, because the platform's overlay scrollbar only
        fades in once you are already scrolling — the one moment you no longer
        need to be told that you can.
      */}
      {rail.ratio < 1 ? (
        <div
          ref={railRef}
          className="bg-fill-strong rounded-pill relative mt-1 h-1.5 w-full overflow-hidden"
        >
          <div
            role="presentation"
            onPointerDown={onRailPointerDown}
            onPointerMove={onRailPointerMove}
            onPointerUp={endRailDrag}
            onPointerCancel={endRailDrag}
            className="bg-ink-faint hover:bg-ink-muted rail-thumb rounded-pill absolute inset-y-0 cursor-grab transition-colors"
            style={
              {
                '--rail-width': `${Math.max(rail.ratio * 100, 8)}%`,
                '--rail-offset': `${rail.offset * 100}%`,
              } as CSSProperties
            }
          />
        </div>
      ) : null}

      {/* The card in hand: off the page, so it has a surface and a shadow of its own. */}
      <AnimatePresence>
        {drag && draggedCard ? (
          <motion.div
            key="kanban-drag-overlay"
            initial={{ scale: 1 }}
            animate={{ scale: reduceMotion ? 1 : 1.02 }}
            exit={{ opacity: 0 }}
            transition={{ duration }}
            aria-hidden="true"
            style={{ x, y, width: drag.width }}
            className="board-card board-card-floating"
          >
            {renderCard(draggedCard)}
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
    </div>
  )
}

// --- Helpers -----------------------------------------------------------------

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function maskFor({ start, end }: { start: boolean; end: boolean }): string | undefined {
  if (!start && !end) return undefined
  const from = start ? 'transparent, black 32px' : 'black'
  const to = end ? 'black calc(100% - 32px), transparent' : 'black'
  return `linear-gradient(to right, ${from}, ${to})`
}

/** How many cards a column holds with the carried one taken out: its last free place. */
function sizeWithout<T extends KanbanCard>(
  column: KanbanColumn<T> | undefined,
  cardId: string,
): number {
  if (!column) return 0
  return column.cards.filter((c) => c.id !== cardId).length
}

type Slot<T> = { kind: 'card'; card: T; index: number } | { kind: 'placeholder' }

/**
 * A column's rows with a place opened at `at`: empty for a card under the pointer, which
 * floats, and with the card itself (`held`) for one moved with the keyboard, which has to
 * stay on the page to keep the focus.
 */
function slots<T extends KanbanCard>(cards: T[], at: number | null, held: T | null): Slot<T>[] {
  const rows: Slot<T>[] = cards.map((card, index) => ({ kind: 'card', card, index }))
  if (at === null) return rows
  const index = clamp(at, 0, rows.length)
  rows.splice(index, 0, held ? { kind: 'card', card: held, index } : { kind: 'placeholder' })
  return rows
}

/** A drop back onto the slot the card came from is not a move. */
function isSameSlot<T extends KanbanCard>(
  drag: DragState,
  target: DropTarget,
  cardById: Map<string, { card: T; column: string; index: number }>,
): boolean {
  const origin = cardById.get(drag.cardId)
  if (!origin) return false
  return origin.column === target.column && origin.index === target.index
}
