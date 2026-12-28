import { CircleAlert } from 'lucide-react'
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

/**
 * One quiet confirmation, with an optional way back.
 *
 * "Hecho" and "Guardado" were silent: the row vanished or the dialog closed and
 * nothing said it had worked. The region is always in the DOM and only its
 * content changes, because a live region that is created together with its
 * message is not reliably announced.
 */

export interface ToastOptions {
  message: string
  action?: { label: string; onAction: () => void }
  /** `error`: something did not happen. The words say so; the colour only backs them. */
  tone?: 'info' | 'error'
}

interface ToastValue {
  show: (toast: ToastOptions) => void
  /** Take it away: what it offered is on the screen now. */
  dismiss: () => void
}

const ToastContext = createContext<ToastValue | null>(null)

const VISIBLE_MS = 6000

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastOptions | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current)
    setToast(null)
  }, [])

  /** Under the pointer or the focus it stays: "Deshacer" must not leave a slow hand. */
  const hold = useCallback(() => window.clearTimeout(timer.current), [])
  const count = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(null), VISIBLE_MS)
  }, [])

  const show = useCallback(
    (next: ToastOptions) => {
      setToast(next)
      count()
    },
    [count],
  )

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const value = useMemo(() => ({ show, dismiss }), [show, dismiss])

  return (
    <ToastContext value={value}>
      {children}
      {/* Above the mobile tab bar (3.5rem) and the floating add; centred on desktop. */}
      <div
        role="status"
        className="bottom-toast pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4 md:bottom-6"
      >
        {toast ? (
          <p
            data-tone={toast.tone ?? 'info'}
            onPointerEnter={hold}
            onPointerLeave={count}
            onFocus={hold}
            onBlur={count}
            className="bg-paper-elevated text-ink shadow-floating pointer-events-auto flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm"
          >
            {toast.tone === 'error' ? (
              <CircleAlert aria-hidden="true" className="text-danger size-4 shrink-0" />
            ) : null}
            <span>{toast.message}</span>
            {toast.action ? (
              <span aria-hidden="true" className="text-ink-muted -mx-1.5">
                ·
              </span>
            ) : null}
            {toast.action ? (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onAction()
                  dismiss()
                }}
                className="text-accent-ink min-h-8 font-medium underline-offset-4 hover:underline"
              >
                {toast.action.label}
              </button>
            ) : null}
          </p>
        ) : null}
      </div>
    </ToastContext>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast(): ToastValue {
  const value = use(ToastContext)
  if (!value) throw new Error('useToast debe usarse dentro de <ToastProvider>')
  return value
}
