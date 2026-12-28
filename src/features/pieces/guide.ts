import { library } from './library'

const RULES = `Además de texto podés mostrar piezas que Campus dibuja. Usalas solo cuando se entiende mejor viéndolo: comparar, un procedimiento, una función, datos, una línea de tiempo, un mapa del tema. Una idea simple va en texto.

Van en un bloque aparte, una definición por línea, primero root:
\`\`\`piezas
root = Hoja([grafico, pasos])
grafico = Funcion(["a*x^2"], -4, 4, [Perilla("a", 1, -3, 3)])
pasos = Pasos([p1, p2])
p1 = Paso("Derivá", "$$f'(x) = 2ax$$")
p2 = Paso("Igualá a cero", "Da $x = 0$.")
\`\`\`
Los argumentos van por posición, sin nombres; los que tienen ? se pueden omitir al final. Los textos van entre comillas dobles y en una sola línea; adentro valen Markdown, fórmulas y los números de fuente. No repitas en texto lo que muestra una pieza. Nunca inventes los datos de Barras, Lineas o LineaDeTiempo.
Hasta 3 piezas por respuesta.

Piezas:`

/** What a model needs to know to draw. `only` leaves the rest out. */
export function piecesGuide(only?: readonly string[]): string {
  const { components } = library.toSpec()
  const lines = Object.entries(components)
    .filter(([name]) => name !== library.root && (!only || only.includes(name)))
    .map(([, { signature, description }]) => `${signature}: ${description ?? ''}`)
  return `${RULES}\n${lines.join('\n')}`
}

/** In a lesson the teacher asks the questions: these show, and nothing more. */
export const TO_SHOW = [
  'Tabla',
  'Pasos',
  'Paso',
  'Comparacion',
  'Lado',
  'Funcion',
  'Perilla',
  'Barras',
  'Lineas',
  'Serie',
  'LineaDeTiempo',
  'Momento',
  'Mapa',
  'Rama',
]

export const FEW = ['Tabla', 'Pasos', 'Paso', 'Comparacion', 'Lado', 'Funcion', 'Perilla']
