import type { EditorView } from '@codemirror/view'
import {
  Bold,
  ChevronDown,
  Code,
  Heading,
  Highlighter,
  Italic,
  Link,
  List,
  ListOrdered,
  ListTodo,
  Paperclip,
  Plus,
  Sigma,
  Strikethrough,
  Table,
  TextQuote,
  type LucideIcon,
} from 'lucide-react'
import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react'

import { useLiquid, type LiquidShape } from '@/components/glass/liquid'

import { insertsFor, runAndOpen } from './editor/complete'
import {
  insertLink,
  insertMath,
  insertTable,
  setHeading,
  toggleInline,
  toggleList,
  toggleQuote,
  type Formats,
  type InlineFormat,
} from './editor/format'

const SHAPE: LiquidShape = { rim: 9, bend: 18, blur: 10 }
const MOD = /Mac|iP(?:hone|ad)/.test(navigator.platform) ? '⌘' : 'Ctrl '
const SHIFT = MOD === '⌘' ? '⇧⌘' : 'Ctrl Shift '

const INLINE: readonly [InlineFormat, string, string, LucideIcon][] = [
  ['bold', 'Negrita', `${MOD}B`, Bold],
  ['italic', 'Cursiva', `${MOD}I`, Italic],
  ['highlight', 'Resaltar', `${SHIFT}H`, Highlighter],
  ['strike', 'Tachar', `${SHIFT}X`, Strikethrough],
  ['code', 'Código', `${SHIFT}C`, Code],
]
const LEVELS = ['Texto', 'Título', 'Subtítulo', 'Apartado'] as const

/** An iPhone's keyboard covers the page without telling it: only this says how much. */
function overKeyboard(bar: HTMLElement) {
  const seen = window.visualViewport
  if (!seen) return
  const place = () => {
    // With the page made bigger by hand, what is not seen is not the keyboard.
    const hidden = seen.scale > 1 ? 0 : window.innerHeight - seen.height - seen.offsetTop
    bar.style.setProperty('--keyboard', `${Math.max(0, Math.round(hidden))}px`)
  }
  place()
  seen.addEventListener('resize', place)
  seen.addEventListener('scroll', place)
  return () => {
    seen.removeEventListener('resize', place)
    seen.removeEventListener('scroll', place)
  }
}

/** What can be done to the text, on one pane of glass over the end of the page. */
export function FormatBar({
  view,
  formats,
  onAttach,
}: {
  view: EditorView
  formats: Formats
  onAttach: () => void
}) {
  const bar = useRef<HTMLDivElement>(null)
  useLiquid(bar, SHAPE)
  useEffect(() => overKeyboard(bar.current!), [])
  const run = (command: (view: EditorView) => unknown) => () => {
    command(view)
    view.focus()
  }

  return (
    <div ref={bar} className="note-bar" role="toolbar" aria-label="Formato">
      <div className="note-bar-row">
        <BarMenu
          label="Tipo de texto"
          face={
            <>
              <Heading aria-hidden="true" />
              <span>{LEVELS[formats.heading] ?? `Título ${formats.heading}`}</span>
              <ChevronDown aria-hidden="true" data-chevron />
            </>
          }
          options={LEVELS.map((name, level) => ({
            name,
            level,
            on: formats.heading === level,
            run: run(setHeading(level)),
          }))}
        />
        <hr />
        {INLINE.map(([kind, name, keys, Icon]) => (
          <Tool
            key={kind}
            name={name}
            keys={keys}
            Icon={Icon}
            on={formats.inline[kind]}
            onPress={run(toggleInline(kind))}
          />
        ))}
        <hr />
        <Tool
          name="Lista"
          keys={`${SHIFT}8`}
          Icon={List}
          on={formats.list === 'bullet'}
          onPress={run(toggleList('bullet'))}
        />
        <Tool
          name="Lista numerada"
          keys={`${SHIFT}7`}
          Icon={ListOrdered}
          on={formats.list === 'number'}
          onPress={run(toggleList('number'))}
        />
        <Tool
          name="Tareas"
          keys={`${SHIFT}9`}
          Icon={ListTodo}
          on={formats.list === 'task'}
          onPress={run(toggleList('task'))}
        />
        <Tool name="Cita" Icon={TextQuote} on={formats.quote} onPress={run(toggleQuote)} />
        <hr />
        {/* These two open a card to write in: the focus goes there. */}
        <Tool
          name="Enlace"
          keys={`${MOD}K`}
          Icon={Link}
          onPress={() => runAndOpen(insertLink)(view)}
        />
        <Tool
          name="Fórmula"
          keys={`${SHIFT}M`}
          Icon={Sigma}
          onPress={() => runAndOpen(insertMath)(view)}
        />
        <Tool name="Tabla" Icon={Table} onPress={run(insertTable)} />
        <BarMenu
          label="Insertar"
          face={<Plus aria-hidden="true" />}
          options={insertsFor(null)
            .filter(
              ({ label, words }) =>
                /^(?:Código|Línea)$/.test(label) || /callout/.test(words ?? ''),
            )
            .map(({ label, Icon, run: insert }) => ({ name: label, Icon, run: run(insert) }))}
        />
      </div>
      <button type="button" className="note-attach" onClick={onAttach}>
        <Paperclip aria-hidden="true" />
        Adjuntar
      </button>
    </div>
  )
}

function Tool({
  name,
  keys,
  Icon,
  on,
  onPress,
}: {
  name: string
  keys?: string
  Icon: LucideIcon
  on?: boolean
  onPress: () => void
}) {
  return (
    <button
      type="button"
      className="note-tool"
      aria-label={name}
      aria-pressed={on}
      title={keys ? `${name} ${keys}` : name}
      // The text keeps the focus and what is selected in it.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPress}
    >
      <Icon aria-hidden="true" />
    </button>
  )
}

interface Option {
  name: string
  Icon?: LucideIcon
  level?: number
  on?: boolean
  run: () => void
}

function BarMenu({
  label,
  face,
  options,
}: {
  label: string
  face: React.ReactNode
  options: readonly Option[]
}) {
  const id = useId()
  const menu = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const anchor = { '--anchor': `--bar${id.replace(/\W/g, '')}` } as CSSProperties

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const way = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!way) return
    event.preventDefault()
    const rows = [...event.currentTarget.querySelectorAll('button')]
    const at = rows.indexOf(document.activeElement as HTMLButtonElement)
    rows[(at + way + rows.length) % rows.length]?.focus()
  }

  return (
    <span className="note-bar-menu" style={anchor}>
      <button
        type="button"
        className="note-tool"
        data-wide={typeof face === 'object' && label === 'Tipo de texto' ? '' : undefined}
        aria-label={label}
        aria-expanded={open}
        title={label}
        popoverTarget={id}
        onMouseDown={(event) => event.preventDefault()}
      >
        {face}
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="group"
        aria-label={label}
        className="menu-pop"
        onBeforeToggle={(event) => {
          if (event.newState === 'open') setOpen(true)
        }}
        onToggle={(event) => {
          setOpen(event.newState === 'open')
          if (event.newState === 'open') event.currentTarget.querySelector('button')?.focus()
        }}
        onKeyDown={onKeyDown}
      >
        {open &&
          options.map(({ name, Icon, level, on, run }) => (
            <button
              key={name}
              type="button"
              className="campus-account-item"
              data-level={level}
              aria-pressed={on}
              onClick={() => {
                menu.current?.hidePopover?.()
                run()
              }}
            >
              {Icon ? <Icon aria-hidden="true" /> : null}
              {name}
            </button>
          ))}
      </div>
    </span>
  )
}
