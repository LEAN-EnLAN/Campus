import { readScript, uncited } from './script'

/**
 * What is seen while a script is said. A model writes each scene before the line it
 * comes in with, `ESCENA: LISTA | título | uno ; dos`; whoever draws gets it as data.
 */
export type SceneKind =
  'title' | 'idea' | 'list' | 'compare' | 'steps' | 'bars' | 'time' | 'image'

export interface Scene {
  /** The line it comes in with. */
  line: number
  kind: SceneKind
  title: string
  items?: string[]
  /** The other side of a comparison. */
  otherTitle?: string
  others?: string[]
  values?: number[]
  /** What to look for, in a picture. */
  find?: string
}

const ROW = /^\W*ESCENA\W*:\s*(.+)$/iu
const NAMES: Record<string, SceneKind> = {
  titulo: 'title',
  idea: 'idea',
  lista: 'list',
  compara: 'compare',
  cuenta: 'steps',
  barras: 'bars',
  tiempo: 'time',
  imagen: 'image',
}
const MOST = 110

const clean = (text = '') =>
  uncited(text)
    .replace(/[*_`$\\{}]+/g, '')
    .replace(/^[\s"«“]+|[\s"»”]+$/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, MOST)
const items = (text = '', most = 5) => text.split(';').map(clean).filter(Boolean).slice(0, most)
/** `1.250,5` and `3,2 %` → a number; anything else is not one. */
function amount(text: string): number {
  const found = /-?\d[\d.]*(?:,\d+)?/.exec(text)?.[0] ?? ''
  const plain =
    /,/.test(found) || /^\d{1,3}(\.\d{3})+$/.test(found) ? found.replace(/\./g, '') : found
  return found ? Number(plain.replace(',', '.')) : Number.NaN
}

type Drawn = Omit<Scene, 'line'>

/** One of its rows. `null` when it says nothing that can be drawn. */
export function readScene(row: string): Drawn | null {
  const [name = '', ...parts] = (ROW.exec(row)?.[1] ?? '').split('|').map((part) => part.trim())
  const kind =
    NAMES[
      name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[^a-z]/g, '')
    ]
  if (!kind) return null
  const title = clean(parts[0])
  const list = items(parts[1])
  switch (kind) {
    case 'title': {
      const under = clean(parts[1])
      return title ? { kind, title, ...(under ? { items: [under] } : {}) } : null
    }
    case 'idea':
      return title ? { kind, title } : null
    case 'list':
      return list.length > 0 ? { kind, title, items: list } : null
    case 'steps': {
      // A sum of one step may come without a name for it.
      const steps = parts.length > 1 ? list : items(parts[0])
      return steps.length > 0
        ? { kind, title: parts.length > 1 ? title : '', items: steps }
        : null
    }
    case 'compare': {
      const [otherTitle, others] = [clean(parts[2]), items(parts[3], 4)]
      return title && otherTitle && list.length > 0 && others.length > 0
        ? { kind, title, items: list.slice(0, 4), otherTitle, others }
        : null
    }
    case 'bars': {
      const pairs = list.map((one) => {
        const at = Math.max(one.lastIndexOf('='), one.lastIndexOf(':'))
        return [one.slice(0, at).trim(), amount(one.slice(at + 1))] as const
      })
      return pairs.length > 1 && pairs.every(([label, n]) => label && n >= 0)
        ? { kind, title, items: pairs.map(([label]) => label), values: pairs.map(([, n]) => n) }
        : null
    }
    case 'time': {
      const dates = list.filter((one) => /^[^:]{1,14}:\s*\S/.test(one))
      return dates.length > 1 ? { kind, title, items: dates } : null
    }
    case 'image':
      return title ? { kind, title: clean(parts[1]) || title, find: title } : null
  }
}

const figures = (text: string) =>
  [...text.matchAll(/\d[\d.,]*/g)].map(([one]) => one.replace(/[.,]+$/, ''))

/**
 * A chart or a date is believed because it is seen. It is only drawn with numbers that
 * are in the student's own material.
 */
function grounded(scene: Drawn, row: string, material: string): boolean {
  if (scene.kind !== 'bars' && scene.kind !== 'time') return true
  const there = new Set(figures(material))
  const said = figures(row)
  return said.length > 0 && said.every((one) => there.has(one))
}

/** Every scene of a script, the first one always its title. */
export function readScenes(
  raw: string,
  title: string,
  subject: string | null,
  material: string,
): Scene[] {
  const rows = raw.split('\n')
  const total = readScript(raw).length
  const byLine = new Map<number, Drawn>()
  rows.forEach((row, i) => {
    const scene = ROW.test(row) ? readScene(row) : null
    if (!scene || !grounded(scene, uncited(row), material)) return
    let line = readScript(rows.slice(0, i).join('\n')).length
    // Two together: each one gets a line, while there are lines.
    while (byLine.has(line)) line++
    if (line < total) byLine.set(line, scene)
  })
  const opening = byLine.get(0)
  if (opening?.kind !== 'title') {
    if (opening && total > 1 && !byLine.has(1)) byLine.set(1, opening)
    byLine.set(0, { kind: 'title', title, ...(subject ? { items: [subject] } : {}) })
  }
  return [...byLine].sort(([a], [b]) => a - b).map(([line, scene]) => ({ line, ...scene }))
}
