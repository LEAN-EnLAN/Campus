import { OPTION_LETTERS } from '@/domain/lesson'

/**
 * What a model sent, made into what a piece can draw. It mixes up types, leaves things out
 * and stops halfway: whatever cannot be told is left empty, never guessed. The screen and
 * the note read from here, so they say the same.
 */
export type Props = Record<string, unknown>

export function text(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number')
    return Number.isFinite(value) ? String(value).replace('.', ',') : ''
  if (typeof value === 'boolean') return value ? 'Sí' : 'No'
  return ''
}
const list = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : value == null ? [] : [value]
const texts = (value: unknown) => list(value).map(text)

/** `null` when it is not one, or when it could be two: "1.200" is not read. */
export function number(value: unknown): number | null {
  if (typeof value === 'number') return Math.abs(value) < 1e100 ? value : null
  if (typeof value !== 'string') return null
  const plain = value.trim().replace(/^[−–]/, '-')
  if (/^-?\d{1,3}(\.\d{3}){2,}(,\d+)?$|^-?\d{1,3}\.\d{3},\d+$/.test(plain))
    return Number(plain.replace(/\./g, '').replace(',', '.'))
  if (/^-?[1-9]\d{0,2}\.\d{3}$/.test(plain)) return null
  return /^-?\d+([.,]\d+)?$/.test(plain) ? Number(plain.replace(',', '.')) : null
}

/** The pieces inside another come as nodes; one written as plain text is its first field. */
function inside(value: unknown, first: string): Props[] {
  return list(value).flatMap((item): Props[] => {
    if (typeof item === 'string' || typeof item === 'number') return [{ [first]: item }]
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return []
    return [('typeName' in item && 'props' in item ? item.props : item) as Props]
  })
}
/** Something to show, or nothing at all. */
const some = <T>(items: T[]): T[] | null => (items.length > 0 ? items : null)

export interface Table {
  head: string[]
  rows: string[][]
}
export function readTable(props: Props): Table | null {
  const rows = list(props.filas)
    .map(texts)
    .filter((row) => row.some(Boolean))
  const wide = Math.max(texts(props.columnas).length, ...rows.map((row) => row.length))
  // Every row as long as the longest, or a cell would sit under another's name.
  const fill = (cells: string[]) => Array.from({ length: wide }, (_, i) => cells[i] ?? '')
  return rows.length > 0 ? { head: fill(texts(props.columnas)), rows: rows.map(fill) } : null
}

export const readSteps = (props: Props) =>
  some(
    inside(props.pasos, 'titulo')
      .map((one) => ({ titulo: text(one.titulo), detalle: text(one.detalle) }))
      .filter((one) => one.titulo || one.detalle),
  )

export const readSides = (props: Props) =>
  some(
    inside(props.lados, 'titulo')
      .map((one) => ({ titulo: text(one.titulo), puntos: texts(one.puntos).filter(Boolean) }))
      .filter((one) => one.titulo || one.puntos.length > 0),
  )

export interface Knob {
  nombre: string
  valor: number
  min: number
  max: number
}
/** More than these do not fit in a hand. */
const MOST_KNOBS = 6
export interface Function {
  expresiones: string[]
  desde: number
  hasta: number
  perillas: Knob[]
}
export function readFunction(props: Props): Function | null {
  const expresiones = texts(props.expresiones).filter(Boolean)
  if (expresiones.length === 0) return null
  const [a, b] = [number(props.desde) ?? -10, number(props.hasta) ?? 10]
  const [desde, hasta] = a === b ? [a - 10, a + 10] : [Math.min(a, b), Math.max(a, b)]
  const perillas: Knob[] = []
  for (const one of inside(props.perillas, 'nombre')) {
    const nombre = text(one.nombre).trim()
    // `x` is the axis: it does not have a value to move.
    if (!/^\p{L}$/u.test(nombre) || nombre === 'x') continue
    if (perillas.length === MOST_KNOBS || perillas.some((knob) => knob.nombre === nombre))
      continue
    const valor = number(one.valor) ?? 1
    const ends = [number(one.min) ?? valor - 5, number(one.max) ?? valor + 5]
    const [min, max] = [Math.min(...ends), Math.max(...ends)]
    if (min < max)
      perillas.push({ nombre, min, max, valor: Math.min(max, Math.max(min, valor)) })
  }
  return { expresiones, desde, hasta, perillas }
}

export interface BarsData {
  titulo: string
  unidad: string
  filas: { nombre: string; valor: number | null }[]
}
export function readBars(props: Props): BarsData | null {
  const valores = list(props.valores).map(number)
  const filas = texts(props.etiquetas).map((nombre, i) => ({
    nombre,
    valor: valores[i] ?? null,
  }))
  if (filas.every((one) => one.valor === null)) return null
  return { titulo: text(props.titulo), unidad: text(props.unidad), filas }
}

export interface LinesData {
  titulo: string
  etiquetas: string[]
  series: { nombre: string; valores: (number | null)[] }[]
}
export function readLines(props: Props): LinesData | null {
  const etiquetas = texts(props.etiquetas)
  const series = inside(props.series, 'nombre')
    .map((one) => {
      const valores = list(one.valores).map(number)
      return { nombre: text(one.nombre), valores: etiquetas.map((_, i) => valores[i] ?? null) }
    })
    .filter((one) => one.valores.some((value) => value !== null))
  return series.length > 0 ? { titulo: text(props.titulo), etiquetas, series } : null
}

export const readTimeline = (props: Props) =>
  some(
    inside(props.momentos, 'que')
      .map((one) => ({
        cuando: text(one.cuando),
        que: text(one.que),
        detalle: text(one.detalle),
      }))
      .filter((one) => one.cuando || one.que),
  )

export function readMap(props: Props) {
  const ramas = inside(props.ramas, 'titulo')
    .map((one) => ({ titulo: text(one.titulo), hijos: texts(one.hijos).filter(Boolean) }))
    .filter((one) => one.titulo || one.hijos.length > 0)
  return ramas.length > 0 ? { centro: text(props.centro), ramas } : null
}

/** A card with one side is not a question. */
export const readCards = (props: Props) =>
  some(
    inside(props.tarjetas, 'frente')
      .map((one) => ({ frente: text(one.frente), dorso: text(one.dorso) }))
      .filter((one) => one.frente && one.dorso),
  )

export interface Question {
  texto: string
  opciones: string[]
  /** From 0. */
  correcta: number
  porque: string
}
/** Without knowing which is right, a question would tell somebody they were wrong. */
export const readQuiz = (props: Props) =>
  some(
    inside(props.preguntas, 'texto').flatMap((one): Question[] => {
      const opciones = texts(one.opciones)
      const said = text(one.correcta).trim()
      const letter = OPTION_LETTERS.findIndex((name) => name === said.toUpperCase())
      const correcta = letter >= 0 ? letter : (number(one.correcta) ?? 0) - 1
      const fits =
        opciones.length > 1 &&
        opciones.length <= OPTION_LETTERS.length &&
        Number.isInteger(correcta) &&
        opciones[correcta]
      if (!fits || opciones.some((option) => !option)) return []
      return [{ texto: text(one.texto), opciones, correcta, porque: text(one.porque) }]
    }),
  )

export const readNext = (props: Props) =>
  some([...new Set(texts(props.preguntas).filter(Boolean))])
