import { useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'

import { NATIVE_RAIL, onNative, sayRail, type RailItem } from '@/lib/native/window'

import type { AccountMenuProps } from './account-menu'
import { isCurrentSection, NAV, NAV_DOCK, NAV_GROUPS, type NavItem } from './nav-model'
import { isCovered } from './ui/layers'

/** Below this the app is a phone, and a phone has tabs. */
const WIDE = '(min-width: 768px)'

const itemOf = (item: NavItem): RailItem => ({
  id: item.to,
  label: item.label,
  icon: item.icon,
  keys: `⌘${NAV.indexOf(item) + 1}`,
})

/**
 * The Mac window's part of the shell: what is chosen in its menu bar and, where it draws
 * the side bar, what that bar holds.
 */
export function useNativeRail({
  pathname,
  shown,
  account,
  actions,
}: {
  pathname: string
  shown: boolean
  account?: Omit<AccountMenuProps, 'tone'>
  actions: Record<'buscar' | 'agregar' | 'barra', () => void> & { agente?: () => void }
}): void {
  const navigate = useNavigate()
  const heard = useRef<(id: string) => void>(() => undefined)
  heard.current = (id) => {
    if (id.startsWith('/')) return void navigate({ to: id })
    if (id === 'account:workspace') return account?.onChangeWorkspace()
    if (id === 'account:feedback') return account?.onFeedback?.()
    if (id === 'account:out') return account?.onSignOut?.()
    actions[id as keyof typeof actions]?.()
  }
  useEffect(() => onNative((id) => heard.current(id)), [])

  // What the page shows that the bar has to follow: its light, its accent, its dialogs.
  const [, looked] = useState(0)
  useEffect(() => {
    if (!NATIVE_RAIL) return
    const look = () => looked((n) => n + 1)
    const wide = window.matchMedia(WIDE)
    const root = new MutationObserver(look)
    root.observe(document.documentElement, { attributeFilter: ['data-theme', 'data-accent'] })
    let covered = false
    const dialogs = new MutationObserver(() => {
      const now = isCovered()
      if (now !== covered) look()
      covered = now
    })
    dialogs.observe(document.body, {
      childList: true,
      subtree: true,
      attributeFilter: ['open', 'aria-modal', 'data-state'],
    })
    wide.addEventListener('change', look)
    return () => {
      root.disconnect()
      dialogs.disconnect()
      wide.removeEventListener('change', look)
    }
  }, [])

  useEffect(() => {
    if (!NATIVE_RAIL) return
    const root = document.documentElement
    const colour = (name: string) => getComputedStyle(root).getPropertyValue(name).trim()
    const local = account?.identity.kind === 'local'
    sayRail({
      shown: shown && window.matchMedia(WIDE).matches,
      covered: isCovered(),
      dark: root.dataset.theme === 'dark',
      accent: colour('--color-accent'),
      muted: colour('--color-ink-muted'),
      still: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      current: NAV.find((item) => isCurrentSection(pathname, item.to))?.to ?? '',
      holds: {
        groups: NAV_GROUPS.map(({ label, items }) => ({ label, items: items.map(itemOf) })),
        dock: [
          { id: 'buscar', label: 'Buscar', icon: 'buscar', keys: '⌘K' },
          ...(actions.agente
            ? [{ id: 'agente', label: 'Agente', icon: 'agente', keys: '⌘J' }]
            : []),
          { id: 'agregar', label: 'Agregar', icon: 'agregar', keys: '⌘N' },
          ...NAV_DOCK.map(itemOf),
        ],
        account: account
          ? {
              id: 'account',
              label:
                account.identity.kind === 'local'
                  ? account.identity.folderName
                  : (account.identity.email ?? 'Tu cuenta'),
              icon: local ? 'local' : 'cloud',
              menu: [
                { id: 'account:workspace', label: 'Cambiar de espacio de trabajo' },
                ...(account.onFeedback
                  ? [{ id: 'account:feedback', label: 'Contanos algo' }]
                  : []),
                ...(account.onSignOut ? [{ id: 'account:out', label: 'Cerrar sesión' }] : []),
              ],
            }
          : null,
      },
    })
  })
  // The start screen, the login: no sections to go to.
  useEffect(() => () => sayRail({ shown: false }), [])
}
