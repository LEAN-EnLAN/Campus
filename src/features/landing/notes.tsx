import { ChevronLeft } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

import { GlassFolder } from '@/components/glass/glass-folder'
import { Button, buttonVariants } from '@/components/ui/button'

import { landingLinks } from './landing-links'
import { Title } from './title'

export function Notes() {
  return (
    <section id="notas" aria-labelledby="lp-notes" className="lp-notes">
      <div className="lp-head">
        <Title id="lp-notes">Tus notas son archivos.</Title>
        <a
          className={buttonVariants({ variant: 'secondary', size: 'lg' })}
          href={landingLinks.windows}
          rel="noopener"
        >
          Descargar para Windows
        </a>
      </div>
      <Folders />
    </section>
  )
}

/** The folders of Notas: open one, put a note in it, read one. */
function Folders() {
  const [folders, setFolders] = useState(FOLDERS)
  const [open, setOpen] = useState<string | null>(null)
  const [reading, setReading] = useState<Note | null>(null)
  const close = useCallback(() => setOpen(null), [])
  const shelf = useRef<HTMLUListElement>(null)
  /** The note just closed: the focus goes back to it, inside its folder. */
  const closed = useRef<string | null>(null)
  useEffect(() => {
    if (reading || !closed.current) return
    shelf.current
      ?.querySelector<HTMLElement>(`[data-open] [aria-label="${closed.current}"]`)
      ?.focus()
    closed.current = null
  }, [reading])

  if (reading)
    return (
      <article className="lp-note">
        <Button
          variant="ghost"
          size="icon-touch"
          aria-label="Volver a las carpetas"
          autoFocus
          onClick={() => {
            closed.current = reading.name
            setReading(null)
          }}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <div>
          <h3 className="display">{reading.name}</h3>
          {reading.lines.map((line) => (
            <p key={line.text}>{line.text}</p>
          ))}
        </div>
      </article>
    )

  return (
    <ul ref={shelf} className="lp-shelf">
      {folders.map((folder, i) => (
        <li key={folder.name}>
          <GlassFolder
            name={folder.name}
            files={folder.notes}
            delay={i}
            open={open === folder.name}
            onPress={() => setOpen(open === folder.name ? null : folder.name)}
            onClose={close}
            onFile={(file) => setReading(folder.notes.find((n) => n.id === file.id) ?? null)}
            onAdd={() =>
              setFolders((all) =>
                all.map((f) =>
                  f === folder ? { ...f, notes: [...f.notes, untitled(f.notes.length)] } : f,
                ),
              )
            }
          />
        </li>
      ))}
    </ul>
  )
}

const note = (name: string, ...headings: string[]) => ({
  id: name,
  name,
  lines: headings.map((text) => ({ level: 2, text })),
})
type Note = ReturnType<typeof note>
const untitled = (at: number) => ({ ...note('Sin título'), id: `nueva-${at}` })

/** What folders of notes look like. Topics, not anyone's plan. */
const FOLDERS = [
  {
    name: 'Proyecto final',
    notes: [
      note('Quién hace qué', 'Backend', 'Informe', 'Presentación'),
      note('Correcciones', 'Achicar el alcance', 'Falta el diagrama'),
      note('Demo', 'Qué mostrar', 'Qué decir si se cae'),
    ],
  },
  {
    name: 'Análisis',
    notes: [
      note('Límites', 'Definición', 'Laterales', 'Al infinito'),
      note('Derivadas', 'Regla de la cadena', 'Máximos y mínimos'),
      note('Integrales', 'Por partes', 'Sustitución'),
    ],
  },
  {
    name: 'Física',
    notes: [
      note('Cinemática', 'MRU', 'MRUV', 'Tiro oblicuo'),
      note('Dinámica', 'Leyes de Newton', 'Rozamiento'),
    ],
  },
  {
    name: 'Algoritmos',
    notes: [
      note('Listas', 'Insertar', 'Recorrer'),
      note('Árboles', 'Recorridos', 'Balanceo'),
      note('Orden', 'Burbuja', 'Quicksort'),
    ],
  },
]
