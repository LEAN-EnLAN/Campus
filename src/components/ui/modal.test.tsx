import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { closeTopLayer, isCovered, useAnyLayer } from './layers'
import { Modal, ModalFooter } from './modal'
import { Palette } from './palette'
import { tabbables } from './tabbable'

function Radios() {
  return (
    <fieldset>
      <legend>Kind</legend>
      <label>
        <input type="radio" name="kind" value="a" className="sr-only" /> A
      </label>
      <label>
        <input type="radio" name="kind" value="b" className="sr-only" defaultChecked /> B
      </label>
      <label>
        <input type="radio" name="kind" value="c" className="sr-only" /> C
      </label>
    </fieldset>
  )
}

function Harness({ onClose = () => {} }: { onClose?: () => void }) {
  return (
    <Modal open onClose={onClose} labelledBy="t">
      <h2 id="t">Title</h2>
      <input aria-label="first" />
      <Radios />
      <ModalFooter>
        <button type="button">Cancel</button>
        <button type="button">Save</button>
      </ModalFooter>
    </Modal>
  )
}

describe('tabbables', () => {
  it('counts a radio group once, on the checked radio', () => {
    const { container } = render(<Radios />)
    const stops = tabbables(container)
    expect(stops).toHaveLength(1)
    expect((stops[0] as HTMLInputElement).value).toBe('b')
  })

  it('falls back to the first radio when none is checked', () => {
    const { container } = render(
      <div>
        <input type="radio" name="g" value="x" />
        <input type="radio" name="g" value="y" />
      </div>,
    )
    expect((tabbables(container)[0] as HTMLInputElement).value).toBe('x')
  })

  it('skips disabled, hidden and tabindex=-1 controls', () => {
    const { container } = render(
      <div>
        <button disabled>no</button>
        <button hidden>no</button>
        <div style={{ display: 'none' }}>
          <button>no</button>
        </div>
        <button tabIndex={-1}>no</button>
        <button>yes</button>
      </div>,
    )
    expect(tabbables(container).map((el) => el.textContent)).toEqual(['yes'])
  })
})

describe('Modal', () => {
  it('has a dialog role and no close button outside it', () => {
    render(<Harness />)
    expect(screen.getByRole('dialog', { name: 'Title' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cerrar' })).toBeNull()
  })

  it('closes on the pointer-only backdrop and on Escape', async () => {
    const onClose = vi.fn()
    const { container } = render(<Harness onClose={onClose} />)
    fireEvent.click(container.querySelector('[aria-hidden="true"]')!)
    expect(onClose).toHaveBeenCalledTimes(1)
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('wraps Tab from the last real control to the first, ignoring sibling radios', async () => {
    render(<Harness />)
    const first = screen.getByLabelText('first')
    await waitFor(() => expect(first).toHaveFocus()) // the open-time focus lands first
    const save = screen.getByRole('button', { name: 'Save' })
    save.focus()
    await userEvent.tab()
    expect(first).toHaveFocus()
    await userEvent.tab({ shift: true })
    expect(save).toHaveFocus()
  })

  it('brings Tab back in when the focus was lost to a click on plain text', async () => {
    render(<Harness />)
    await waitFor(() => expect(screen.getByLabelText('first')).toHaveFocus())
    ;(document.activeElement as HTMLElement).blur()
    await userEvent.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus()
  })
})

describe('one dialog over another', () => {
  function Two({ under, over }: { under: () => void; over: (() => void) | null }) {
    return (
      <>
        <Harness onClose={under} />
        {over ? (
          <Palette
            name="Over"
            label="Over field"
            placeholder=""
            query=""
            onQuery={() => {}}
            count={0}
            active={0}
            onActive={() => {}}
            onChoose={() => {}}
            onClose={over}
          >
            {() => <p>Heading</p>}
          </Palette>
        ) : null}
      </>
    )
  }

  it('has the focus the moment it opens, and gives it back past an autofocus', async () => {
    const user = userEvent.setup()
    function Page() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Abrir
          </button>
          <Modal open={open} onClose={() => setOpen(false)} labelledBy="t">
            <h2 id="t">Title</h2>
            <input aria-label="first" />
            <input aria-label="second" autoFocus />
          </Modal>
        </>
      )
    }
    render(<Page />)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    // No waiting: the next key typed has to land here.
    expect(screen.getByLabelText('second')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Abrir' })).toHaveFocus()
  })

  it('Escape closes the one on top and only that one, wherever the focus is', async () => {
    const under = vi.fn()
    const over = vi.fn()
    const { rerender } = render(<Two under={under} over={null} />)
    rerender(<Two under={under} over={over} />)
    await waitFor(() => expect(screen.getByLabelText('Over field')).toHaveFocus())
    ;(document.activeElement as HTMLElement).blur()
    await userEvent.keyboard('{Escape}')
    expect(over).toHaveBeenCalledTimes(1)
    expect(under).not.toHaveBeenCalled()

    rerender(<Two under={under} over={null} />)
    await userEvent.keyboard('{Escape}')
    expect(under).toHaveBeenCalledTimes(1)
  })

  it('gives the focus back to the page when it opened from a dialog that closed', async () => {
    const user = userEvent.setup()
    function Page() {
      const [open, setOpen] = useState<'one' | 'two' | null>(null)
      return (
        <>
          <button type="button" onClick={() => setOpen('one')}>
            Abrir
          </button>
          {open === 'one' ? (
            <Modal open onClose={() => setOpen(null)} labelledBy="one">
              <h2 id="one">One</h2>
              <button type="button" onClick={() => setOpen('two')}>
                Seguir
              </button>
            </Modal>
          ) : null}
          <Modal open={open === 'two'} onClose={() => setOpen(null)} labelledBy="two">
            <h2 id="two">Two</h2>
            <input aria-label="field" />
          </Modal>
        </>
      )
    }
    render(<Page />)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    await user.click(screen.getByRole('button', { name: 'Seguir' }))
    expect(screen.getByLabelText('field')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Abrir' })).toHaveFocus()
  })

  it('when what opened it leaves with what it did, the focus stays nearby', async () => {
    function List() {
      const [rows, setRows] = useState(['uno', 'dos'])
      const [open, setOpen] = useState<string | null>(null)
      return (
        <main>
          <button type="button">lejos</button>
          <section>
            {rows.map((row) => (
              <p key={row}>
                <button type="button" onClick={() => setOpen(row)}>
                  {row}
                </button>
              </p>
            ))}
          </section>
          <Modal open={open !== null} onClose={() => setOpen(null)} labelledBy="b">
            <h2 id="b">Borrar</h2>
            <button
              type="button"
              onClick={() => {
                setOpen(null)
                // The list hears about it later, as with a real save.
                setTimeout(() => setRows((now) => now.filter((row) => row !== open)), 20)
              }}
            >
              Sí
            </button>
          </Modal>
        </main>
      )
    }
    const user = userEvent.setup()
    render(<List />)
    await user.click(screen.getByRole('button', { name: 'uno' }))
    await user.click(screen.getByRole('button', { name: 'Sí' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'uno' })).toBeNull())
    await waitFor(() => expect(screen.getByRole('button', { name: 'dos' })).toHaveFocus())
  })

  it('Back closes the one on top, and there is something to close only while one is open', async () => {
    const onClose = vi.fn()
    const Any = () => <output>{String(useAnyLayer())}</output>
    const { rerender } = render(<Any />)
    expect(screen.getByRole('status')).toHaveTextContent('false')
    expect(closeTopLayer()).toBe(false)
    rerender(
      <>
        <Any />
        <Harness onClose={onClose} />
      </>,
    )
    await waitFor(() => expect(screen.getByText('true')).toBeInTheDocument())
    expect(closeTopLayer()).toBe(true)
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('Escape is heard first by what is inside, and never by what is under', async () => {
    const said: string[] = []
    const under = () => said.push('under')
    document.addEventListener('keydown', under)
    render(
      <Modal open onClose={() => said.push('close')} labelledBy="t">
        <h2 id="t">Title</h2>
        <input aria-label="hour" onKeyDown={() => said.push('field')} />
      </Modal>,
    )
    await userEvent.keyboard('{Escape}')
    document.removeEventListener('keydown', under)
    expect(said).toEqual(['field', 'close'])
  })

  it('leaves Tab to a question of the browser over it', () => {
    render(<Harness />)
    const question = document.body.appendChild(document.createElement('dialog'))
    const answer = question.appendChild(document.createElement('button'))
    answer.focus()
    const real = document.querySelector.bind(document)
    // jsdom has no top layer.
    const query = vi
      .spyOn(document, 'querySelector')
      .mockImplementation((s: string) => (s === 'dialog:modal' ? question : real(s)))
    // `false` when somebody prevented it.
    expect(fireEvent.keyDown(answer, { key: 'Tab' })).toBe(true)
    query.mockRestore()
    question.remove()
  })

  it('keeps what is being typed when the window comes back', async () => {
    const field = (query: string) => (
      <Palette
        name="P"
        label="Field"
        placeholder=""
        query={query}
        onQuery={() => {}}
        count={0}
        active={0}
        onActive={() => {}}
        onChoose={() => {}}
        onClose={() => {}}
      >
        {() => null}
      </Palette>
    )
    render(field('last question'))
    const input = screen.getByLabelText<HTMLInputElement>('Field')
    // Opening on the last question, typing replaces it.
    expect(input.selectionEnd! - input.selectionStart!).toBe('last question'.length)
    input.setSelectionRange(4, 4)
    fireEvent.blur(input)
    fireEvent.focus(input)
    expect(input.selectionStart).toBe(4)
    expect(input.selectionEnd).toBe(4)
  })

  it('leaves the page scrolling again, in whatever order they close', () => {
    const one = render(<Harness />)
    const two = render(<Harness />)
    expect(document.body.style.overflow).toBe('hidden')
    expect(isCovered()).toBe(true)
    one.unmount()
    expect(document.body.style.overflow).toBe('hidden')
    two.unmount()
    expect(document.body.style.overflow).toBe('')
    expect(isCovered()).toBe(false)
  })
})
