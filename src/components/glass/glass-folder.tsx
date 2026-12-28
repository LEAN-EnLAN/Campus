import { Plus } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'

import { plural } from '@/lib/text/plural'

import { hashString, paintArt, rng } from './folder-art'

export interface FolderFile {
  id: string
  name: string
  /** What it really says, a line each. */
  lines: readonly { text: string; level: number }[]
}

/* Drawn at 340 by 272 and scaled to the width it is given, so the shapes are fixed. */
const WIDTH = 340
const BACK =
  "path('M0 56A22 22 0 0 1 22 34L146 34C170 34 172 0 198 0L318 0A22 22 0 0 1 340 22L340 250A22 22 0 0 1 318 272L22 272A22 22 0 0 1 0 250Z')"
const FRONT =
  'M0 22A22 22 0 0 1 22 0L118 0C144 0 146 32 172 32L318 32A22 22 0 0 1 340 54L340 176A22 22 0 0 1 318 198L22 198A22 22 0 0 1 0 176Z'
const MOST_VISIBLE = 4

/**
 * A folder you can use, drawn as an object: a back with a picture, the files it really
 * has, and a pane of frosted glass that blurs whatever goes behind it. The glass leans on
 * its hinge under the pointer; open, it falls forward and the files fan out, each one a
 * button; `onAdd` puts a key on it, and what is added drops in from above.
 *
 * Glassmorphism Folder Cards by Kedhareswer Naidu (21st.dev), over the tokens of Campus:
 * the picture is made from the student's accent and follows the theme.
 */
export function GlassFolder({
  name,
  files,
  open = false,
  onPress,
  onClose,
  onFile,
  onAdd,
  delay = 0,
}: {
  name: string
  files: readonly FolderFile[]
  open?: boolean
  onPress: () => void
  /** Escape, or a press anywhere else, while it is open. */
  onClose?: (() => void) | undefined
  onFile?: ((file: FolderFile) => void) | undefined
  onAdd?: (() => void) | undefined
  /** In steps: a row of folders arrives one after the other. */
  delay?: number
}) {
  const root = useRef<HTMLDivElement>(null)
  const hit = useRef<HTMLButtonElement>(null)
  const [here, setHere] = useState(() => typeof IntersectionObserver === 'undefined')
  /** The ones it came with. Any other was put in while it was being looked at. */
  const [first] = useState(() => new Set(files.map((file) => file.id)))

  useEffect(() => {
    const element = root.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const size = new ResizeObserver(([entry]) => {
      if (entry) element.style.setProperty('--k', String(entry.contentRect.width / WIDTH))
    })
    size.observe(element)
    return () => size.disconnect()
  }, [])

  useEffect(() => {
    const element = root.current
    if (!element || here) return
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setHere(true)
      },
      { threshold: 0.25 },
    )
    seen.observe(element)
    return () => seen.disconnect()
  }, [here])

  useEffect(() => {
    if (!open || !onClose) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      onClose()
      hit.current?.focus()
    }
    const onDown = (event: globalThis.PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) onClose()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open, onClose])

  /** The light and the angle follow the pointer. The styles ignore it with less motion. */
  function look(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === 'touch') return
    const box = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - box.left) / box.width) * 2 - 1
    const y = ((event.clientY - box.top) / box.height) * 2 - 1
    event.currentTarget.style.setProperty('--at-x', x.toFixed(3))
    event.currentTarget.style.setProperty('--at-y', y.toFixed(3))
  }
  function lookAway(event: PointerEvent<HTMLElement>) {
    event.currentTarget.style.setProperty('--at-x', '0')
    event.currentTarget.style.setProperty('--at-y', '0')
  }

  // The last ones are at the front, against the glass.
  const visible = files.slice(-MOST_VISIBLE)
  const added = files.length - first.size
  const count = `${files.length} ${plural(files.length, 'nota', 'notas')}`

  return (
    <div
      ref={root}
      className="folder"
      data-open={open || undefined}
      data-here={here || undefined}
      style={{ '--delay': delay } as CSSProperties}
      onPointerMove={look}
      onPointerLeave={lookAway}
    >
      <div className="folder-stage">
        <div className="folder-tilt">
          <span className="folder-shadow" />
          <div className="folder-back" style={{ clipPath: BACK }}>
            <FolderArt seed={hashString(name) % 997} />
          </div>
          <div
            className="folder-front"
            data-gave={added > 0 ? (added % 2 ? 'a' : 'b') : undefined}
            style={{ clipPath: `path('${FRONT}')` }}
          >
            <svg viewBox="0 0 340 198" aria-hidden="true">
              <path d={FRONT} />
            </svg>
            <button
              ref={hit}
              type="button"
              className="folder-hit"
              aria-expanded={onClose ? open : undefined}
              aria-label={`${name}, ${count}`}
              onClick={onPress}
            />
            <p aria-hidden="true">
              <strong>{name}</strong>
              <small key={count}>{count}</small>
            </p>
          </div>
          {/* After the glass for the keyboard, behind it on the screen. */}
          <div className="folder-files" inert={!open}>
            {visible.map((file, i) => {
              const random = rng(hashString(file.id))
              return (
                <button
                  key={file.id}
                  type="button"
                  className="folder-file"
                  aria-label={file.name}
                  data-new={!first.has(file.id) || undefined}
                  style={
                    {
                      '--slot': visible.length > 1 ? (i / (visible.length - 1)) * 2 - 1 : 0,
                      '--depth': visible.length - 1 - i,
                      '--off': `${((random() - 0.5) * 10).toFixed(2)}px`,
                      '--turn': `${((random() - 0.5) * 3.2).toFixed(2)}deg`,
                      zIndex: i + 1,
                    } as CSSProperties
                  }
                  onClick={() => onFile?.(file)}
                >
                  <b>{file.name}</b>
                  {file.lines.slice(0, 5).map((line, n) => (
                    <span key={n} data-level={Math.min(line.level, 3)}>
                      {line.text}
                    </span>
                  ))}
                </button>
              )
            })}
          </div>
          {onAdd ? (
            <button
              type="button"
              className="folder-key"
              aria-label={`Nueva nota en ${name}`}
              onClick={onAdd}
            >
              <Plus key={added} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/** The picture on the back, in the colours the theme gives it (`--folder-art`). */
function FolderArt({ seed }: { seed: number }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    let last = 0
    const paint = () => {
      const turn = ++last
      const colors =
        getComputedStyle(canvas)
          .getPropertyValue('--folder-art')
          .match(/#[0-9a-f]{6}/gi) ?? []
      if (colors.length < 2) return
      const recipe = {
        style: 'marble',
        colors,
        scale: 0.66,
        warp: 3.2,
        angle: -0.5,
        gloss: 0.5,
        veins: 0.4,
      } as const
      void paintArt(recipe, seed, canvas.width, canvas.height).then((picture) => {
        if (turn !== last) return
        canvas.getContext('2d')?.drawImage(picture, 0, 0)
        canvas.dataset.ready = ''
      })
    }
    paint()
    const looks = new MutationObserver(paint)
    looks.observe(document.documentElement, { attributeFilter: ['data-theme', 'data-accent'] })
    return () => {
      last = -1
      looks.disconnect()
    }
  }, [seed])

  return <canvas ref={ref} width={364} height={296} aria-hidden="true" />
}
