import { render, waitFor } from '@testing-library/react'
import { expect, it } from 'vitest'

import { Formula } from './math'

const LONG = 'a_1 + b_1 = c_1 + d_1 + e_1 + f_1 + g_1 + h_1'

it('takes the colours out, and not the words that look like one', async () => {
  const { container } = render(
    <>
      <Formula tex={'\\text{color: rojo; y sigue} = \\textcolor{red}{x} + z'} />
      <Formula tex={'\\colorbox{yellow}{y}'} />
    </>,
  )
  await waitFor(() => expect(container.querySelectorAll('math')).not.toHaveLength(0))
  expect(container.textContent).toMatch(/color:.rojo;.y.sigue/)
  expect(container.textContent).toContain('z')
  expect(container.innerHTML).not.toMatch(/red|yellow|#f/)
})

it('a long one is in pieces that are whole', async () => {
  for (const tex of [
    LONG,
    `\\quad ${LONG}`,
    `\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix} = ${LONG}`,
  ]) {
    const { container, unmount } = render(<Formula tex={tex} />)
    await waitFor(() => expect(container.querySelector('math')).not.toBeNull())
    const all = [...container.querySelectorAll('math')]
    expect(all.length, tex).toBeGreaterThan(1)
    // None inside another, none empty, and nothing out of them.
    expect(
      all.every((one) => one.parentElement!.className === 'formula' && one.textContent),
    ).toBe(true)
    unmount()
  }
})
