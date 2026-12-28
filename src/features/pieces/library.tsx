import './quiet'

import {
  createLibrary,
  defineComponent,
  useIsStreaming,
  useRenderNode,
} from '@openuidev/react-lang'
import { Fragment, use, type ComponentType, type ReactNode } from 'react'
import { z } from 'zod/v4'

import { sayMath } from '@/domain/say-math'
import { Inline, RichText } from '@/features/assistant/rich-text'

import { AskContext } from './ask-context'
import { Bars, FunctionPlot, Lines, readable } from './charts'
import { MOST_SERIES } from './plot'
import {
  readBars,
  readCards,
  readFunction,
  readLines,
  readMap,
  readNext,
  readQuiz,
  readSides,
  readSteps,
  readTable,
  readTimeline,
  text,
  type Function,
  type Props,
  type Table as TableData,
} from './read'
import { Cards, Quiz } from './study'
import { Wide } from './wide'

/**
 * What a model can answer with besides words. It writes OpenUI Lang (Thesys, MIT), a line
 * per piece, and Campus draws its own components as the lines arrive: a model never sends
 * markup nor code to run, only which of these and with what.
 *
 * Text anywhere in them is Campus' own Markdown, so formulas and `[1]` work inside.
 */
const words = z.array(z.string())
const nothing = () => null

/** What nothing could be read from. While it arrives, nothing yet. */
export const Failed = () => <p className="pieces-failed">Esta parte llegó mal escrita.</p>

/** A piece drawn from what could be read of what came. */
function from<T>(read: (props: Props) => T | null, Draw: ComponentType<{ data: T }>) {
  return function Piece({ props }: { props: Props }) {
    const arriving = useIsStreaming()
    const data = read(props)
    if (data !== null) return <Draw data={data} />
    return arriving ? null : <Failed />
  }
}

type Data<T extends (props: Props) => unknown> = { data: NonNullable<ReturnType<T>> }

function Table({ data: { head, rows } }: { data: TableData }) {
  return (
    <Wide className="piece" label="Tabla">
      <table>
        {head.some(Boolean) ? (
          <thead>
            <tr>
              {head.map((name, i) =>
                name ? (
                  <th key={i} scope="col">
                    <Inline text={name} />
                  </th>
                ) : (
                  <td key={i} />
                ),
              )}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>
                  <Inline text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Wide>
  )
}

const Steps = ({ data }: Data<typeof readSteps>) => (
  <ol className="piece steps">
    {data.map((step, i) => (
      <li key={i}>
        <strong>
          <Inline text={step.titulo} />
        </strong>
        {step.detalle ? <RichText text={step.detalle} /> : null}
      </li>
    ))}
  </ol>
)

const Sides = ({ data }: Data<typeof readSides>) => (
  <div className="piece sides">
    {data.map((side, i) => (
      <section key={i}>
        <h3>
          <Inline text={side.titulo} />
        </h3>
        <ul>
          {side.puntos.map((point, j) => (
            <li key={j}>
              <Inline text={point} />
            </li>
          ))}
        </ul>
      </section>
    ))}
  </div>
)

function Chart({ data }: { data: Function }) {
  const arriving = useIsStreaming()
  const { formulas } = readable(data)
  // A letter on its way: with it, the ones that wait for it can be drawn too.
  if (arriving && formulas.length < Math.min(data.expresiones.length, MOST_SERIES)) return null
  return formulas.length > 0 ? <FunctionPlot data={data} /> : <Failed />
}

const Timeline = ({ data }: Data<typeof readTimeline>) => (
  <ol className="piece timeline">
    {data.map((one, i) => (
      <li key={i}>
        <span>
          <Inline text={one.cuando} />
        </span>
        <strong>
          <Inline text={one.que} />
        </strong>
        {one.detalle ? <RichText text={one.detalle} /> : null}
      </li>
    ))}
  </ol>
)

const Map = ({ data: { centro, ramas } }: Data<typeof readMap>) => (
  <div className="piece map">
    <strong>
      <Inline text={centro} />
    </strong>
    <ul>
      {ramas.map((branch, i) => (
        <li key={i}>
          <span>
            <Inline text={branch.titulo} />
          </span>
          {branch.hijos.length > 0 ? (
            <ul>
              {branch.hijos.map((child, j) => (
                <li key={j}>
                  <Inline text={child} />
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ul>
  </div>
)

const Texto = defineComponent({
  name: 'Texto',
  description: 'Un párrafo en Markdown, entre dos piezas.',
  props: z.object({ texto: z.string() }),
  component: ({ props }) => <RichText text={text(props.texto)} />,
})
const Tabla = defineComponent({
  name: 'Tabla',
  description: 'Para comparar varias cosas por varias características.',
  props: z.object({ columnas: words, filas: z.array(words) }),
  component: from(readTable, Table),
})
const Paso = defineComponent({
  name: 'Paso',
  description: 'Uno de los pasos. El detalle es Markdown; las cuentas van entre $$.',
  props: z.object({ titulo: z.string(), detalle: z.string().optional() }),
  component: nothing,
})
const Pasos = defineComponent({
  name: 'Pasos',
  description: 'Un procedimiento o la resolución de un ejercicio, en orden.',
  props: z.object({ pasos: z.array(Paso.ref) }),
  component: from(readSteps, Steps),
})
const Lado = defineComponent({
  name: 'Lado',
  description: 'Una de las cosas que se comparan.',
  props: z.object({ titulo: z.string(), puntos: words }),
  component: nothing,
})
const Comparacion = defineComponent({
  name: 'Comparacion',
  description: 'Dos o tres ideas una al lado de la otra.',
  props: z.object({ lados: z.array(Lado.ref) }),
  component: from(readSides, Sides),
})
const Perilla = defineComponent({
  name: 'Perilla',
  description:
    'Una letra de la función que se puede mover: nombre de una letra, valor inicial.',
  props: z.object({ nombre: z.string(), valor: z.number(), min: z.number(), max: z.number() }),
  component: nothing,
})
const Funcion = defineComponent({
  name: 'Funcion',
  description:
    'Gráfico de hasta 3 funciones de x, escritas como "a*x^2 + 1" o "sen(x)", sin LaTeX. Con perillas se ve qué hace cada parámetro.',
  props: z.object({
    expresiones: words,
    desde: z.number(),
    hasta: z.number(),
    perillas: z.array(Perilla.ref).optional(),
  }),
  component: from(readFunction, Chart),
})
const Barras = defineComponent({
  name: 'Barras',
  description: 'Cantidades de lo mismo, para comparar tamaños.',
  props: z.object({
    titulo: z.string(),
    etiquetas: words,
    valores: z.array(z.number()),
    unidad: z.string().optional(),
  }),
  component: from(readBars, Bars),
})
const Serie = defineComponent({
  name: 'Serie',
  description: 'Una línea: un valor por etiqueta.',
  props: z.object({ nombre: z.string(), valores: z.array(z.number()) }),
  component: nothing,
})
const Lineas = defineComponent({
  name: 'Lineas',
  description:
    'Cómo cambia algo en el tiempo o por etapas. Hasta 3 series con la misma unidad.',
  props: z.object({ titulo: z.string(), etiquetas: words, series: z.array(Serie.ref) }),
  component: from(readLines, Lines),
})
const Momento = defineComponent({
  name: 'Momento',
  description: 'Un punto de la línea de tiempo.',
  props: z.object({ cuando: z.string(), que: z.string(), detalle: z.string().optional() }),
  component: nothing,
})
const LineaDeTiempo = defineComponent({
  name: 'LineaDeTiempo',
  description: 'Hechos en orden: historia, un proceso legal, las etapas de algo.',
  props: z.object({ momentos: z.array(Momento.ref) }),
  component: from(readTimeline, Timeline),
})
const Rama = defineComponent({
  name: 'Rama',
  description: 'Una idea que sale del centro, y las que salen de ella.',
  props: z.object({ titulo: z.string(), hijos: words.optional() }),
  component: nothing,
})
const Mapa = defineComponent({
  name: 'Mapa',
  description: 'Mapa conceptual de un tema: el centro y de 2 a 6 ramas.',
  props: z.object({ centro: z.string(), ramas: z.array(Rama.ref) }),
  component: from(readMap, Map),
})
const Tarjeta = defineComponent({
  name: 'Tarjeta',
  description: 'Pregunta corta adelante, respuesta corta atrás.',
  props: z.object({ frente: z.string(), dorso: z.string() }),
  component: nothing,
})
const Tarjetas = defineComponent({
  name: 'Tarjetas',
  description: 'Tarjetas para memorizar definiciones, fórmulas o fechas.',
  props: z.object({ tarjetas: z.array(Tarjeta.ref) }),
  component: from(readCards, ({ data }) => <Cards tarjetas={data} />),
})
const Pregunta = defineComponent({
  name: 'Pregunta',
  description:
    'De 2 a 4 opciones; correcta es su número, desde 1. El porqué se ve al contestar.',
  props: z.object({
    texto: z.string(),
    opciones: words,
    correcta: z.number(),
    porque: z.string().optional(),
  }),
  component: nothing,
})
const Prueba = defineComponent({
  name: 'Prueba',
  description: 'Preguntas para ver si se entendió. Solo si piden practicar o que les tomen.',
  props: z.object({ preguntas: z.array(Pregunta.ref) }),
  component: from(readQuiz, ({ data }) => <Quiz preguntas={data} />),
})
const Seguir = defineComponent({
  name: 'Seguir',
  description: 'De 2 a 3 preguntas que valdría la pena hacer ahora. Siempre al final.',
  props: z.object({ preguntas: words }),
  component: function Next({ props }) {
    const ask = use(AskContext)
    const preguntas = readNext(props)
    if (!ask || !preguntas) return null
    return (
      <div className="piece next-asks">
        {preguntas.map((question) => (
          <button
            key={question}
            type="button"
            aria-label={sayMath(question)}
            onClick={() => ask(question)}
          >
            <Inline text={question} />
          </button>
        ))}
      </div>
    )
  },
})
const Hoja = defineComponent({
  name: 'Hoja',
  description: 'Lo que contiene a las piezas, una debajo de la otra.',
  props: z.object({
    piezas: z.array(
      z.union([
        Texto.ref,
        Tabla.ref,
        Pasos.ref,
        Comparacion.ref,
        Funcion.ref,
        Barras.ref,
        Lineas.ref,
        LineaDeTiempo.ref,
        Mapa.ref,
        Tarjetas.ref,
        Prueba.ref,
        Seguir.ref,
      ]),
    ),
  }),
  component: function Sheet({ props }): ReactNode {
    const render = useRenderNode()
    const arriving = useIsStreaming()
    // A paragraph written with no piece around it is a paragraph.
    const pieces = (Array.isArray(props.piezas) ? (props.piezas as unknown[]) : []).filter(
      (piece) => piece != null,
    )
    if (pieces.length === 0) return arriving ? null : <Failed />
    return (
      <div className="pieces">
        {pieces.map((piece, i) =>
          typeof piece === 'string' ? (
            <RichText key={i} text={piece} />
          ) : (
            <Fragment key={i}>{render(piece)}</Fragment>
          ),
        )}
      </div>
    )
  },
})

export const library = createLibrary({
  root: 'Hoja',
  components: [
    Hoja,
    Texto,
    Tabla,
    Pasos,
    Paso,
    Comparacion,
    Lado,
    Funcion,
    Perilla,
    Barras,
    Lineas,
    Serie,
    LineaDeTiempo,
    Momento,
    Mapa,
    Rama,
    Tarjetas,
    Tarjeta,
    Prueba,
    Pregunta,
    Seguir,
  ],
})

type Schema = ReturnType<typeof library.toJSONSchema>
type Definition = { properties?: Record<string, unknown>; required?: string[] }

/**
 * The library's reader leaves out what is not of the type it expects, and the rest of the
 * list moves up: a year written as a number would put every amount under another's name.
 * With no types it lets everything through, and `read.ts` knows what to do with it.
 */
function loose(whole: boolean): Schema {
  const schema = library.toJSONSchema() as Schema & { $defs?: Record<string, Definition> }
  const $defs = Object.fromEntries(
    Object.entries(schema.$defs ?? {}).map(([name, one]) => [
      name,
      {
        ...one,
        properties: Object.fromEntries(
          Object.keys(one.properties ?? {}).map((property) => [property, {}]),
        ),
        // While it arrives a piece waits for what it needs; at the end, what came is what there is.
        required: whole ? one.required?.slice(0, 1) : one.required,
      },
    ]),
  )
  return { ...schema, $defs } as Schema
}
/** To read an answer that is still arriving, and one that is whole. */
export const arrivingLibrary = { ...library, toJSONSchema: () => loose(false) }
export const wholeLibrary = { ...library, toJSONSchema: () => loose(true) }
