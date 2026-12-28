import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'

import { ArtIcon } from '@/components/art/icon'
import { GlassFill } from '@/components/glass/glass'

/**
 * The one box: a plan, a date or a question, typed or dictated.
 *
 * Its shape (one glass pane, the text on top, controls below, the round send at
 * the end that turns into stop) is adapted from T3 Code's composer, MIT. See
 * THIRD_PARTY_NOTICES.md.
 */
export function Composer({
  value,
  onChange,
  onSubmit,
  placeholder,
  label = 'Qué tenés que estudiar, o una pregunta',
  busy = false,
  onStop,
  dictation,
  footer,
  autoFocus = false,
}: {
  value: string
  onChange: (value: string) => void
  onSubmit: (text: string) => void
  placeholder: string
  /** What the box is for, for who cannot see it. */
  label?: string
  busy?: boolean
  onStop?: () => void
  /** The microphone, where this computer can listen. */
  dictation?: ReactNode
  /** Left of the controls: which agent answers. */
  footer?: ReactNode
  autoFocus?: boolean
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  // Grows with the text up to a third of the window, then scrolls.
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return
    box.style.height = 'auto'
    box.style.height = `${Math.min(box.scrollHeight, window.innerHeight / 3)}px`
  }, [value])

  useEffect(() => {
    if (autoFocus) ref.current?.focus({ preventScroll: true })
  }, [autoFocus])

  function submit() {
    if (value.trim() && !busy) onSubmit(value.trim())
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      submit()
    }
  }

  return (
    <form
      className="composer glass"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <GlassFill />
      <textarea
        data-bare
        ref={ref}
        rows={1}
        value={value}
        aria-label={label}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="composer-bar">
        <div className="composer-footer">{footer}</div>
        {dictation}
        {busy && onStop ? (
          <button type="button" className="composer-send" aria-label="Frenar" onClick={onStop}>
            <ArtIcon name="detener" active />
          </button>
        ) : (
          <button
            type="submit"
            className="composer-send group"
            aria-label="Enviar"
            disabled={!value.trim()}
          >
            <ArtIcon name="enviar" active={value.trim() !== ''} />
          </button>
        )}
      </div>
    </form>
  )
}
