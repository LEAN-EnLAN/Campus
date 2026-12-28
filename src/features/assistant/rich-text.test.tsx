import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Inline, RichText, WordsContext } from './rich-text'

describe('what a model writes', () => {
  it('draws formulas as MathML, inline and on their own line', async () => {
    const { container } = render(
      <RichText text={'Mirá $x^2$ y \\(y\\).\n\n$$\n\\frac{1}{2}\n$$\n\nListo.'} />,
    )
    await waitFor(() => expect(container.querySelectorAll('math')).toHaveLength(3))
    expect(container.querySelector('math mfrac')).not.toBeNull()
  })

  it('knows money from a formula', () => {
    const { container } = render(<RichText text="Sale $500 y $600 cada una." />)
    expect(container.querySelector('.formula')).toBeNull()
    expect(container).toHaveTextContent('Sale $500 y $600 cada una.')
  })

  it('shows broken TeX and HTML as they were written', async () => {
    const { container } = render(
      <RichText text={'$\\frac{1}{$ y <img src=x onerror="alert(1)">'} />,
    )
    await waitFor(() => expect(container).toHaveTextContent('\\frac{1}{'))
    expect(container.querySelector('img')).toBeNull()
  })

  it('keeps code as code, formulas and all, even while it arrives', () => {
    render(<RichText text={'Usá `$a$`:\n```c\nint *p;'} />)
    expect(screen.getByText('$a$').tagName).toBe('CODE')
    expect(screen.getByText('int *p;').closest('pre')).not.toBeNull()
  })

  it('numbers what came numbered', () => {
    const { container } = render(<RichText text={'1. **Uno**\n2. dos\n- otra'} />)
    expect(container.querySelectorAll('ol li')).toHaveLength(2)
    expect(container.querySelectorAll('ul li')).toHaveLength(1)
  })

  it('goes on counting after a formula or a paragraph', () => {
    const { container } = render(
      <RichText text={'1. Uno\n\n$$x$$\n\n2. Dos\n\nAparte.\n\n3. Tres\n\n4. Cuatro'} />,
    )
    const lists = [...container.querySelectorAll('ol')]
    expect(lists.map((list) => list.start)).toEqual([1, 2, 3])
    expect(lists[2]!.children).toHaveLength(2)
  })

  it('keeps under a point what is under it', () => {
    const { container } = render(<RichText text={'1. Uno\n   - a\n   - b\n2. Dos'} />)
    expect(container.querySelectorAll('ol')).toHaveLength(1)
    expect(container.querySelectorAll('ol > li')).toHaveLength(2)
    expect(container.querySelectorAll('ol > li > ul > li')).toHaveLength(2)
  })

  it('takes a sign with a bar for the sign', () => {
    const { container } = render(<RichText text={'Sale \\$5 o \\$6 y ***listo***.'} />)
    expect(container).toHaveTextContent('Sale $5 o $6 y listo.')
    expect(container.querySelector('.formula')).toBeNull()
  })

  it('shows no half of anything while it arrives', () => {
    const { container, rerender } = render(<RichText text="Da $\\frac{1}" arriving />)
    expect(container).toHaveTextContent(/^Da$/)
    rerender(<RichText text={'Da:\n```pie'} arriving />)
    expect(container.querySelector('pre')).toBeNull()
    rerender(<RichText text={'Da $\\frac{1}'} />)
    expect(container).toHaveTextContent('Da $\\frac{1}')
  })

  it('draws a formula in the ink of the page, with nothing that covers it', async () => {
    const { container } = render(
      <RichText
        text={'$\\color{white} x$ y $\\rule{900em}{900em}$ y $\\href{javascript:a}{b}$'}
      />,
    )
    await waitFor(() => expect(container.querySelectorAll('math')).toHaveLength(2))
    expect(container.innerHTML).not.toMatch(/white|black|900em"|href=/)
  })

  it('draws a table, with its bars inside code and formulas', async () => {
    const { container } = render(
      <RichText
        text={
          'Mirá:\n| Caso | **Vale** |\n|:---|---:|\n| `a|b` | $|x|$ |\n| uno \\| dos | $500 |\n| falta |\n\nListo.'
        }
      />,
    )
    const rows = [...container.querySelectorAll('tr')].map((row) => row.children)
    expect(rows.map((cells) => cells.length)).toEqual([2, 2, 2, 2])
    expect(screen.getByRole('columnheader', { name: 'Vale' })).toBeInTheDocument()
    expect(screen.getByText('a|b').tagName).toBe('CODE')
    expect(rows[2]![0]).toHaveTextContent('uno | dos')
    expect(rows[2]![1]).toHaveTextContent('$500')
    await waitFor(() => expect(rows[1]![1]!.querySelector('math')).not.toBeNull())
    expect(screen.getByText('Listo.')).toBeInTheDocument()
  })

  it('does not take bars for a table', () => {
    const { container } = render(<RichText text={'|x| = 3\n|y| = 4\n\n---\na | b'} />)
    expect(container.querySelector('table')).toBeNull()
    expect(container).toHaveTextContent('|x| = 3|y| = 4a | b')
  })

  it('draws a quote, however deep, and what is in it', () => {
    const { container } = render(
      <RichText text={`> Uno **dos**\n>\n> - tres\n\n${'>'.repeat(20_000)} hondo`} />,
    )
    const quotes = container.querySelectorAll('blockquote')
    expect(quotes).toHaveLength(2)
    expect(quotes[0]!.querySelector('strong')).toHaveTextContent('dos')
    expect(quotes[0]!.querySelectorAll('li')).toHaveLength(1)
    expect(quotes[1]).toHaveTextContent(/^hondo$/)
  })

  it('follows a link only to a page, and out of here', () => {
    render(
      <RichText text="- Leé [la **guía**](https://es.wikipedia.org/wiki/Ohm_(unidad)) y [f](x)." />,
    )
    const link = screen.getByRole('link', { name: 'la guía(se abre en otra pestaña)' })
    expect(link).toHaveAttribute('href', 'https://es.wikipedia.org/wiki/Ohm_(unidad)')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(link.closest('li')).toHaveTextContent('y [f](x).')
  })

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    '//otra.com',
    '/settings',
    'https://google.com@otra.com',
    'https://',
  ])('shows only the words of %s', (address) => {
    const { container } = render(<RichText text={`Mirá [esto](${address}) y ya.`} />)
    expect(container.querySelector('a, script')).toBeNull()
    expect(container).toHaveTextContent('Mirá esto y ya.')
  })

  it('asks nobody for a picture, and keeps the number of a source', () => {
    const cite = (text: string) => text.replace('[1]', '«uno»')
    const { container } = render(
      <WordsContext value={cite}>
        <RichText text="![un plano](https://a.com/x.png) Es así [1](https://a.com)." />
      </WordsContext>,
    )
    expect(container.querySelector('img, a')).toBeNull()
    expect(container).toHaveTextContent('un plano Es así «uno».')
  })

  it('in a button a link is its words', () => {
    render(
      <button>
        <Inline text="Ver [la guía](https://a.com)" />
      </button>,
    )
    expect(screen.getByRole('button', { name: 'Ver la guía' }).querySelector('a')).toBeNull()
  })
})
