import { Type } from 'lucide-react'

import { SegmentedControl } from '@/components/ui/segmented-control'

import { changeLook, useNoteLook } from './note-look'

const PAPERS = [
  ['plain', 'Lisa'],
  ['dots', 'Puntos'],
  ['grid', 'Cuadrícula'],
  ['lines', 'Renglones'],
] as const

/** Letter, size, width and paper. What is chosen is seen on the sheet behind. */
export function NoteLookMenu({ id }: { id: string }) {
  const look = useNoteLook()
  return (
    <span className="note-look">
      <button
        type="button"
        className="notes-tool"
        aria-label="Hoja"
        title="Hoja"
        popoverTarget={id}
      >
        <Type aria-hidden="true" />
      </button>
      <div
        id={id}
        popover="auto"
        role="group"
        aria-label="Hoja"
        className="menu-pop note-look-card"
      >
        <div className="note-papers">
          {PAPERS.map(([paper, name]) => (
            <button
              key={paper}
              type="button"
              aria-pressed={look.paper === paper}
              onClick={() => changeLook({ paper })}
            >
              <i data-paper={paper} aria-hidden="true" />
              {name}
            </button>
          ))}
        </div>
        <SegmentedControl
          label="Letra"
          value={look.letter}
          onChange={(letter) => changeLook({ letter })}
          options={[
            { value: 'sans', label: 'Palo seco' },
            { value: 'serif', label: 'Libro' },
            { value: 'mono', label: 'Máquina' },
          ]}
        />
        <SegmentedControl
          label="Tamaño"
          value={look.size}
          onChange={(size) => changeLook({ size })}
          options={[
            { value: 's', label: 'Chica' },
            { value: 'm', label: 'Media' },
            { value: 'l', label: 'Grande' },
          ]}
        />
        <SegmentedControl
          label="Ancho"
          value={look.width}
          onChange={(width) => changeLook({ width })}
          options={[
            { value: 'narrow', label: 'Columna' },
            { value: 'wide', label: 'Todo el ancho' },
          ]}
        />
      </div>
    </span>
  )
}
