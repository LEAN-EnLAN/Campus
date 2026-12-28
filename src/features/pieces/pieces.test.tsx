import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RichText } from '@/features/assistant/rich-text'

import { AskContext } from './ask-context'
import { piecesGuide, TO_SHOW } from './guide'
import { library } from './library'
import { withUnit } from './numbers'
import Pieces from './pieces'
import { EVERYTHING } from './sample.fixture'
import { howToDraw } from './teach'
import { toMarkdown } from './to-markdown'

afterEach(() => vi.restoreAllMocks())
const fenced = (code: string) => `Mirá:\n\n\`\`\`piezas\n${code}\n\`\`\`\n\nListo.`

describe('what a model draws', () => {
  it('draws one of everything inside an answer', async () => {
    const error = vi.spyOn(console, 'error')
    const { container } = render(<RichText text={fenced(EVERYTHING)} />)
    await waitFor(() => expect(container.querySelector('.pieces')).not.toBeNull())
    for (const one of [
      '.plot-line',
      '.piece-table td',
      '.steps li',
      '.sides h3',
      '.bars dt',
      '.timeline li',
      '.map li',
      '.card',
      '.quiz',
    ])
      expect(container.querySelector(one), one).not.toBeNull()
    await waitFor(() => expect(container.querySelector('.steps mfrac')).not.toBeNull())
    expect(container).not.toHaveTextContent('Hoja(')
    expect(screen.getByText('Listo.')).toBeInTheDocument()
    expect(error).not.toHaveBeenCalled()
  })

  it('never breaks, wherever the answer is cut', () => {
    const error = vi.spyOn(console, 'error')
    const { rerender } = render(<Pieces code="" arriving />)
    for (let end = 0; end <= EVERYTHING.length; end += 7)
      rerender(<Pieces code={EVERYTHING.slice(0, end)} arriving />)
    expect(screen.queryByText('Esta parte llegó mal escrita.')).toBeNull()
    expect(error).not.toHaveBeenCalled()
  })

  it('says it when nothing of it can be read', () => {
    render(<Pieces code="esto no es nada" arriving={false} />)
    expect(screen.getByText('Esta parte llegó mal escrita.')).toBeInTheDocument()
  })

  it('moves a letter of the function', () => {
    const code = 'root = Hoja([f])\nf = Funcion(["a*x"], 0, 2, [Perilla("a", 1, -3, 3)])'
    const { container } = render(<Pieces code={code} arriving={false} />)
    const before = container.querySelector('.plot-line')!.getAttribute('d')
    fireEvent.change(screen.getByRole('slider', { name: /a/ }), { target: { value: '2' } })
    expect(container.querySelector('.plot-line')!.getAttribute('d')).not.toBe(before)
  })

  it('takes a question at a time and says why', () => {
    const code =
      'root = Hoja([q])\nq = Prueba([Pregunta("¿2+2?", ["3", "4"], 2, "Porque sí."), Pregunta("¿1+1?", ["2", "3"], 1)])'
    render(<Pieces code={code} arriving={false} />)
    fireEvent.click(screen.getByRole('button', { name: /3/ }))
    expect(screen.getByText('No es esta')).toBeInTheDocument()
    expect(screen.getByText('Es esta')).toBeInTheDocument()
    expect(screen.getByText('Porque sí.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    fireEvent.click(screen.getByRole('button', { name: /2/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Ver cómo te fue' }))
    expect(screen.getByText('1').closest('p')).toHaveTextContent('1 de 2')
  })

  it('keeps the keyboard where the question goes on', () => {
    const code =
      'root = Hoja([q])\nq = Prueba([Pregunta("¿2+2?", ["3", "4"], 2), Pregunta("¿1+1?", ["2", "3"], 1)])'
    render(<Pieces code={code} arriving={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'B: 4' }))
    expect(screen.getByRole('button', { name: 'Siguiente' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByText('¿1+1?')).toHaveFocus()
  })

  it('goes on with the conversation only where there is one', () => {
    const code = 'root = Hoja([s])\ns = Seguir(["¿Y después?"])'
    const ask = vi.fn()
    const { rerender } = render(<Pieces code={code} arriving={false} />)
    expect(screen.queryByRole('button')).toBeNull()
    rerender(
      <AskContext value={ask}>
        <Pieces code={code} arriving={false} />
      </AskContext>,
    )
    fireEvent.click(screen.getByRole('button', { name: '¿Y después?' }))
    expect(ask).toHaveBeenCalledWith('¿Y después?')
  })
})

const draw = (code: string) =>
  render(<Pieces code={`root = Hoja([p])\np = ${code}`} arriving={false} />).container
const cells = (container: Element) =>
  [...container.querySelectorAll('tr')].map((row) =>
    [...row.children].map((c) => c.textContent),
  )

describe('what a model gets wrong', () => {
  it('keeps every cell under its name, whatever its type', () => {
    expect(
      cells(draw('Tabla(["Año", "Nota", "Turno"], [[2021, 6.5, "Noche"], ["2022"]])')),
    ).toEqual([
      ['Año', 'Nota', 'Turno'],
      ['2021', '6,5', 'Noche'],
      ['2022', '', ''],
    ])
  })

  it('never gives an amount to another name', () => {
    const container = draw('Barras("Horas", ["a", "b", "c", "d"], ["1,5", "x", NaN, 3], "h")')
    expect(
      [...container.querySelectorAll('.bars > div')].map((row) => row.textContent),
    ).toEqual(['a1,5 h', 'bsin dato', 'csin dato', 'd3 h'])
  })

  it('draws what is below zero to the other side of it', () => {
    const container = draw('Barras("Saldo", ["a", "b", "c"], [30, -10, 0])')
    const bars = [...container.querySelectorAll<HTMLElement>('.bars-bar')]
    expect(bars.map((bar) => [bar.style.marginLeft, bar.style.width])).toEqual([
      ['25%', '75%'],
      ['0%', '25%'],
    ])
  })

  it('leaves a hole where there is no value', () => {
    const container = draw(
      'Lineas("Aprobados", [2020, 2021, 2022, 2023], [Serie("A", [1, 2, null, 4])])',
    )
    expect(container.querySelectorAll('.plot-line')).toHaveLength(2)
    expect(container.querySelector('.plot-line[data-alone]')).not.toBeNull()
  })

  it('writes the lines that have no colour left', () => {
    const series = ['A', 'B', 'C', 'D'].map((name, i) => `Serie("${name}", [${i}, ${i}])`)
    const container = draw(`Lineas("Cuatro", ["x", "y"], [${series.join(', ')}])`)
    expect(container.querySelectorAll('.plot-line')).toHaveLength(3)
    expect(container.querySelector('.piece-table')).toHaveTextContent('ABCD')
  })

  it('does not ask what it cannot correct', () => {
    draw('Prueba([Pregunta("Mal", ["a", "b"], 7), Pregunta("Bien", ["a", "b"], "B")])')
    expect(screen.queryByText('Mal')).toBeNull()
    expect(screen.getByText('1 de 1')).toBeInTheDocument()
  })

  it('makes a letter with no ends one that can be moved, and leaves out the idle ones', () => {
    draw('Funcion(["c*cos(x)"], 4, -4, [Perilla("c", 2), Perilla("k", 1, 0, 2)])')
    expect(screen.getAllByRole('slider')).toHaveLength(1)
    expect(screen.getByRole('slider')).toHaveAttribute('max', '7')
    expect(screen.getByRole('img', { name: /de −4 a 4/ })).toBeInTheDocument()
  })

  it.each([
    'Funcion(["x^2 + ["], 0, 1)',
    'Tabla([], [])',
    'Barras("Nada", ["a"], ["x"])',
    'Mapa("Centro", [])',
    'Torta("no existe")',
  ])('says it when %s says nothing', (code) => {
    expect(draw(code)).toHaveTextContent('Esta parte llegó mal escrita.')
  })

  it.each([
    'Funcion(["x"], -1e999, 1e999)',
    'Funcion(["sen(x)^2 + cos(x)^2"], 0, 1e-300)',
    'Funcion(["x^x^x", "1/0", "tan(1000x)"], -1e90, 1e90)',
    'Lineas("L", ["a", "b"], [Serie("s", [1e308, -1e308])])',
    'Lineas("L", ["a", "b"], [Serie("s", [1, 1.0000000000000002])])',
    'Barras("B", ["a", "b"], [1e308, -1e308])',
    'Texto(p)',
    'Pasos([Paso(Texto("a"), [1]), {titulo: 3}, null, 7])',
  ])('stands %s', (code) => {
    const error = vi.spyOn(console, 'error')
    const { innerHTML } = draw(code)
    expect(innerHTML).not.toMatch(/NaN|Infinity|undefined|\[object/)
    expect(toMarkdown(`\`\`\`piezas\nroot = Hoja([p])\np = ${code}\n\`\`\``)).not.toMatch(
      /NaN|Infinity|undefined|\[object/,
    )
    expect(error).not.toHaveBeenCalled()
  })

  it('stands any order of its own signs', () => {
    const error = vi.spyOn(console, 'error')
    // The same ones each time: a failure can be looked at.
    let seed = 7
    const upTo = (most: number) => (seed = (seed * 48271) % 2147483647) % most
    const { rerender } = render(<Pieces code="" arriving />)
    for (let i = 0; i < 120; i++) {
      const [a, b] = [upTo(EVERYTHING.length), upTo(60)]
      const sign = ['', '"', ')', ']', ',', 'null', '-1e9', '\n', '\\', '$', '{}'][upTo(11)]!
      const code = EVERYTHING.slice(0, a) + sign + EVERYTHING.slice(a + b)
      rerender(<Pieces code={code} arriving={i % 2 === 0} />)
      expect(() => toMarkdown(fenced(code))).not.toThrow()
    }
    expect(error).not.toHaveBeenCalled()
    // 120 drawings: with the computer busy it takes more than the usual five seconds.
  }, 30_000)
})

describe('an amount with its unit', () => {
  it('goes where it is written, and money has two decimals or none', () => {
    expect(withUnit('12', '')).toBe('12')
    expect(withUnit('12,5', 'h')).toBe('12,5 h')
    expect(withUnit('1.200,5', '$')).toBe('$ 1.200,50')
    expect(withUnit('1.200,55', 'US$')).toBe('US$ 1.200,55')
    expect(withUnit('40', '$')).toBe('$ 40')
  })
})

describe('the note that is kept', () => {
  it('writes every piece as Markdown', () => {
    const note = toMarkdown(fenced(EVERYTHING))
    expect(note).toContain('Mirá:')
    expect(note).toContain('| $x^n$ | $n x^{n-1}$ |')
    expect(note).toContain(String.raw`$$f'(x) = \frac{2}{3} x$$`)
    expect(note).toContain('| Límites | 12 |')
    expect(note).toContain('| 2024 | 58 | 61 |')
    expect(note).toContain('- **1687**: Newton publica los Principia. Con fluxiones.')
    expect(note).toContain('  - Cadena')
    expect(note).toContain('Es la B: ')
    expect(note).not.toContain('piezas')
    expect(note).not.toContain('optimizar')
  })
  const note = (code: string) =>
    toMarkdown(`\`\`\`piezas\nroot = Hoja([p])\np = ${code}\n\`\`\``)
  it('does not let a bar or a line break a table', () => {
    expect(note(String.raw`Tabla(["a|b", "$|x|$"], [["uno\ndos", "$\|v\|$"], [3]])`)).toBe(
      String.raw`| a\|b | $\vert x\vert$ |
| --- | --- |
| uno dos | $\Vert v\Vert$ |
| 3 |  |`,
    )
  })
  it('says with what letters a function was drawn', () => {
    expect(note('Funcion(["a*x^2"], -4, 4, [Perilla("a", 0.5, 0, 3)])')).toBe(
      '- $a\\,x^2$\n\nCon $a = 0{,}5$, $x$ de −4 a 4.',
    )
  })
  it('keeps a step with what is under it', () => {
    expect(note('Pasos([Paso("Uno", "Va:\\n$$x$$"), Paso("Dos")])')).toBe(
      '1. **Uno**\n\n   Va:\n   $$x$$\n\n2. **Dos**',
    )
  })
  it('keeps what came with no sheet, and the words of a fence left open', () => {
    expect(toMarkdown('```piezas\nroot = Texto("Hola")\n\nY nada más.')).toBe(
      'Hola\n\nY nada más.',
    )
  })
  it('leaves plain answers as they were', () => {
    expect(toMarkdown('Hola.\n\n```c\nint x;\n```')).toBe('Hola.\n\n```c\nint x;\n```')
  })
})

describe('what models are told', () => {
  it('names every piece there is, and no others', () => {
    const guide = piecesGuide()
    for (const name of Object.keys(library.toSpec().components)) expect(guide).toContain(name)
    expect(guide).toContain('Paso(titulo: string, detalle?: string)')
    expect(guide.length).toBeLessThan(4500)
  })
  it('leaves the questions to the teacher in a lesson', async () => {
    const guide = await howToDraw('lesson')
    expect(guide).toContain('Funcion(')
    for (const name of ['Prueba(', 'Tarjetas(', 'Seguir(']) expect(guide).not.toContain(name)
    expect(TO_SHOW.every((name) => name in library.toSpec().components)).toBe(true)
  })
})
