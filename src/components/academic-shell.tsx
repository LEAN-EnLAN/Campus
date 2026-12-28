import { Link, useRouterState } from '@tanstack/react-router'
import { Ellipsis, PanelLeft, Plus } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

import { useRail } from '@/lib/hooks/use-rail'
import { NATIVE_RAIL } from '@/lib/native/window'
import { cn } from '@/lib/utils'

import { ArtIcon, type ArtIconName } from './art/icon'
import { CampusLogo } from './brand/campus-logo'
import { Backdrop, GlassFill } from './glass/glass'

import { AccountMenu, type AccountMenuProps } from './account-menu'
import {
  APP_KEYS,
  isCurrentSection,
  isInMore,
  MORE_GROUPS,
  NAV_DOCK,
  NAV_GROUPS,
  NAV,
  showsFloatingAdd,
  TAB_ITEMS,
  type NavGroup,
  type NavItem,
} from './nav-model'
import { useNativeRail } from './native-rail'
import { Button } from './ui/button'

/**
 * Routes whose surface is a WORKSPACE, not a document.
 *
 * Every other screen is a column of prose that scrolls the page: capped at a
 * readable measure, centred, padded, growing as tall as its content. A
 * workspace is the opposite contract — it owns the viewport, its own panes do
 * the scrolling, and its header and status bar stay put. Those two contracts
 * need different height rules all the way up the tree: `min-h-dvh` gives the
 * document surface room to grow, and by doing so it denies every descendant a
 * definite height, so an editor inside it can never form a scroll box.
 */
const WORKSPACE_ROUTES = ['/vault', '/calendar']

/**
 * The app shell: a glass rail, the main surface, and an optional context column.
 *
 * Desktop has no top bar: search, agent, add and settings are a dock of icons at the
 * foot of the rail, over the account, so every screen starts at its own title. Mobile is a floating tab bar
 * and a thin top line. Styles in `styles/shell.css`.
 */
export function AcademicShell({
  children,
  rail,
  onQuickCapture,
  onSearch,
  onAssistant,
  account,
  todayMark = null,
}: {
  children: ReactNode
  rail?: ReactNode
  onQuickCapture: () => void
  onSearch: () => void
  /** Opens the study assistant (Ctrl/Cmd+J). Absent, no button. */
  onAssistant?: () => void
  /** The avatar menu. Tone is the shell's call (named at the foot of the rail, a circle on a phone). */
  account?: Omit<AccountMenuProps, 'tone'>
  /** What Hoy has going on, said on its place in the navigation from anywhere else. */
  todayMark?: Mark | null
}) {
  const pathname = useRouterState({ select: (state) => state.location.pathname })

  const railRef = useRef<HTMLElement>(null)
  const side = useRail(railRef)

  useNativeRail({
    pathname,
    shown: !side.hidden || side.peeking,
    account,
    actions: {
      buscar: onSearch,
      agregar: onQuickCapture,
      agente: onAssistant,
      barra: side.toggle,
    },
  })

  const isCurrent = (to: string) => isCurrentSection(pathname, to)
  const floatingAdd = showsFloatingAdd(pathname)

  const markOf = (item: NavItem) =>
    item.to === '/today' && !isCurrent('/today') ? todayMark : null

  const isWorkspace = WORKSPACE_ROUTES.some((to) => pathname.startsWith(to))

  return (
    <div
      className={cn('campus-blue bg-paper', isWorkspace ? 'workspace-frame' : 'min-h-dvh')}
      data-rail={side.hidden ? 'hidden' : 'shown'}
    >
      <Backdrop full={pathname === '/today'} weather />
      <a href="#contenido" className="skip-link">
        Saltar al contenido
      </a>

      {/* The 1440 cap is a READING measure, and a workspace is not reading.
          On a 2560px screen it leaves 560px of dead paper down each side while
          the top stays pinned — which is why the calendar looked
          like it shrank from three edges and not the fourth. Documents keep the
          cap; the calendar and the vault take the whole window. */}
      <div className={cn('flex w-full', isWorkspace && 'h-full')}>
        {/* ---- Desktop navigation: one pane of glass, nothing else on top ---- */}
        {side.hidden ? <RailToggle hidden onClick={side.toggle} /> : null}
        {NATIVE_RAIL ? (
          // The window draws it (desktop/src-tauri/src/mac/rail.rs): this is its room.
          <div className="rail" aria-hidden="true" />
        ) : (
          <nav
            ref={railRef}
            aria-label="Principal"
            className="rail glass"
            data-peeking={side.peeking || undefined}
            inert={side.hidden && !side.peeking}
          >
            <GlassFill />
            <div className="rail-scroll">
              <div className="rail-top">
                <Link to="/today" className="rail-brand" aria-label="Campus, ir a Hoy">
                  <CampusLogo decorative />
                  <span className="display">Campus</span>
                </Link>
                <RailToggle hidden={side.hidden} onClick={side.toggle} />
              </div>

              {NAV_GROUPS.map((group) => (
                <Group key={group.items[0]?.to} label={group.label} className="rail-group">
                  {group.items.map((item) => (
                    <NavLink
                      key={item.to}
                      item={item}
                      current={isCurrent(item.to)}
                      mark={markOf(item)}
                    />
                  ))}
                </Group>
              ))}

              <div className="rail-group rail-foot">
                <div className="rail-dock">
                  <DockAction icon="buscar" label="Buscar" keys="⌘K" onClick={onSearch} />
                  {onAssistant ? (
                    <DockAction icon="agente" label="Agente" keys="⌘J" onClick={onAssistant} />
                  ) : null}
                  <DockAction
                    icon="agregar"
                    label="Agregar"
                    keys="⌘N"
                    onClick={onQuickCapture}
                  />
                  {NAV_DOCK.map((item) => (
                    <Link
                      key={item.to}
                      to={item.to}
                      aria-label={item.label}
                      title={item.label}
                      aria-current={isCurrent(item.to) ? 'page' : undefined}
                      className="dock-action group"
                    >
                      <ArtIcon name={item.icon} active={isCurrent(item.to)} />
                    </Link>
                  ))}
                </div>
                {account ? <AccountMenu {...account} tone="rail" /> : null}
              </div>
            </div>
          </nav>
        )}

        {/* ---- Main + rail ---- */}
        <div className={cn('flex min-w-0 flex-1 flex-col', isWorkspace && 'min-h-0')}>
          <MobileTopBar onSearch={onSearch} onAssistant={onAssistant} account={account} />

          <div
            className={cn(
              'flex min-w-0 flex-1 flex-col',
              isWorkspace ? 'min-h-0 pb-16 md:pb-0' : 'lg:flex-row lg:gap-6 lg:px-8',
            )}
          >
            <main
              id="contenido"
              className={cn(
                'min-w-0 flex-1',
                isWorkspace
                  ? // Full bleed, viewport-bounded: the workspace is the frame.
                    // No measure cap, no page padding, no centring — those are
                    // what left a 189px dead gutter beside the explorer.
                    //
                    // `flex flex-col` is load-bearing, not tidiness. As a block
                    // this passed no definite height to its child, so the
                    // child's `flex-1` did nothing, and a grandchild asking for
                    // `height: 100%` of an auto-height parent went circular —
                    // the calendar measured 33554432px, the browser's ceiling.
                    'workspace-pane'
                  : cn(
                      'px-4 pt-5 sm:px-6 md:pt-7 lg:px-0 lg:pb-16',
                      // Room for the tab bar, and for the floating "+" only when
                      // there is one: padding for a button that is not there is
                      // dead paper, and a button with no padding covers rows.
                      floatingAdd ? 'pb-36' : 'pb-24',
                    ),
                // With no context rail the reserved 260px would read as dead space
                // on a wide screen, so the notebook surface centres instead.
                !rail && !isWorkspace && 'w-full',
              )}
            >
              {children}
            </main>

            {rail ? (
              <aside
                aria-label="Contexto"
                className={cn(
                  'lg:w-rail w-full shrink-0 px-4 sm:px-6 lg:px-0 lg:pt-8 lg:pb-16',
                  floatingAdd ? 'pb-36' : 'pb-24',
                )}
              >
                {rail}
              </aside>
            ) : null}
          </div>
        </div>
      </div>

      <MobileBottomNav
        pathname={pathname}
        isCurrent={isCurrent}
        floatingAdd={floatingAdd}
        onQuickCapture={onQuickCapture}
        markOf={markOf}
      />
    </div>
  )
}

function RailToggle({ hidden, onClick }: { hidden: boolean; onClick: () => void }) {
  const says = hidden ? 'Mostrar la barra lateral' : 'Ocultar la barra lateral'
  return (
    <button
      type="button"
      className="rail-toggle"
      aria-label={says}
      title={`${says} (⌘B)`}
      onClick={onClick}
    >
      <PanelLeft aria-hidden="true" />
    </button>
  )
}

/** Places that go together, under what they have in common. */
function Group({
  label,
  className,
  children,
}: {
  label: NavGroup['label']
  className: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <div
      role={label ? 'group' : undefined}
      aria-labelledby={label ? id : undefined}
      className={className}
    >
      {label ? (
        <p id={id} className="nav-head">
          {label}
        </p>
      ) : null}
      {children}
    </div>
  )
}

/** A word on a place of the navigation, and the same thing for who hears it. */
interface Mark {
  short: string
  long: string
}

function NavLink({
  item,
  current,
  mark = null,
}: {
  item: NavItem
  current: boolean
  mark?: Mark | null
}) {
  return (
    <Link
      to={item.to}
      aria-current={current ? 'page' : undefined}
      aria-label={mark ? `${item.label}, ${mark.long}` : undefined}
      className="rail-link group"
    >
      <ArtIcon name={item.icon} active={current} />
      {item.label}
      {mark ? <span className="rail-mark">{mark.short}</span> : null}
      {APP_KEYS && !mark ? <kbd aria-hidden="true">⌘{NAV.indexOf(item) + 1}</kbd> : null}
    </Link>
  )
}

function DockAction({
  icon,
  label,
  keys,
  onClick,
}: {
  icon: ArtIconName
  label: string
  keys: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={`${label} (${keys})`}
      className="dock-action group"
    >
      <ArtIcon name={icon} active={false} />
    </button>
  )
}

function MobileTopBar({
  onSearch,
  onAssistant,
  account,
}: {
  onSearch: () => void
  onAssistant?: () => void
  account?: Omit<AccountMenuProps, 'tone'>
}) {
  return (
    <header className="phone-top md:hidden">
      <Link to="/today" className="rail-brand" aria-label="Campus, ir a Hoy">
        <CampusLogo decorative />
        <span className="display">Campus</span>
      </Link>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onSearch}
          aria-label="Buscar"
          className="phone-action group"
        >
          <ArtIcon name="buscar" active={false} className="size-5" />
        </button>
        {onAssistant ? (
          <button
            type="button"
            onClick={onAssistant}
            aria-label="Abrir asistente"
            className="phone-action group"
          >
            <ArtIcon name="agente" active={false} className="size-5" />
          </button>
        ) : null}
        {account ? <AccountMenu {...account} tone="paper" /> : null}
      </div>
    </header>
  )
}

function MobileBottomNav({
  pathname,
  isCurrent,
  floatingAdd,
  onQuickCapture,
  markOf,
}: {
  pathname: string
  isCurrent: (to: string) => boolean
  floatingAdd: boolean
  onQuickCapture: () => void
  markOf: (item: NavItem) => Mark | null
}) {
  const [moreOpen, setMoreOpen] = useState(false)

  const more = useRef<HTMLButtonElement>(null)

  // Leaving the page is the end of the menu, whatever the way.
  useEffect(() => setMoreOpen(false), [pathname])

  useEffect(() => {
    if (!moreOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setMoreOpen(false)
      more.current?.focus()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [moreOpen])

  const moreCurrent = isInMore(pathname)

  return (
    <>
      {/* Quick capture floats above the bar so it stays reachable with a thumb.
          Not rendered where the page already has its own add control or where
          it would sit on top of the content (see `showsFloatingAdd`). */}
      {floatingAdd ? (
        <Button
          variant="primary"
          onClick={onQuickCapture}
          aria-label="Agregar entrega"
          className="phone-add shadow-floating fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 size-13 rounded-full md:hidden"
        >
          <Plus aria-hidden="true" className="size-5" />
        </Button>
      ) : null}

      {moreOpen ? (
        <>
          <div
            aria-hidden="true"
            onClick={() => setMoreOpen(false)}
            className="fixed inset-0 z-40 md:hidden"
          />
          <nav
            id="mas-secciones"
            aria-label="Más secciones"
            // The section already on screen changes no path: the tap still ends the menu.
            onClick={() => setMoreOpen(false)}
            className="bg-paper-elevated shadow-floating fixed right-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 w-56 max-w-[calc(100vw-1.5rem)] rounded-lg p-1 md:hidden"
          >
            {MORE_GROUPS.map((group) => (
              <Group key={group.items[0]?.to} label={group.label} className="more-group">
                {group.items.map((item) => (
                  <MoreLink key={item.to} item={item} current={isCurrent(item.to)} />
                ))}
              </Group>
            ))}
          </nav>
        </>
      ) : null}

      {/* A distinct label: two landmarks named the same thing is a real a11y defect. */}
      <nav aria-label="Secciones" className="phone-tabs glass md:hidden">
        <GlassFill />
        {TAB_ITEMS.map((item) => {
          const current = isCurrent(item.to)
          const mark = markOf(item)
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-label={mark ? `${item.label}, ${mark.long}` : undefined}
              aria-current={current ? 'page' : undefined}
              className="phone-tab group"
            >
              <ArtIcon name={item.icon} active={current} className="size-6" />
              {mark?.short ?? item.label}
            </Link>
          )
        })}

        <button
          ref={more}
          type="button"
          aria-expanded={moreOpen}
          aria-controls={moreOpen ? 'mas-secciones' : undefined}
          aria-current={moreCurrent ? 'page' : undefined}
          onClick={() => setMoreOpen((open) => !open)}
          className="phone-tab"
        >
          <Ellipsis aria-hidden="true" className="size-6" />
          Más
        </button>
      </nav>
    </>
  )
}

function MoreLink({ item, current }: { item: NavItem; current: boolean }) {
  return (
    <Link
      to={item.to}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'group flex min-h-11 items-center gap-3 rounded-md px-3 text-sm transition-colors',
        current
          ? 'bg-accent-soft text-accent-ink font-medium'
          : 'text-ink hover:bg-fill-strong',
      )}
    >
      <ArtIcon name={item.icon} active={current} className="size-5" />
      {item.label}
    </Link>
  )
}
