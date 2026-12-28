import { Check, ChevronsUpDown, Search } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'

import { Modal } from '@/components/ui/modal'
import { normalize } from '@/domain/search'
import type { Model } from '@/lib/ai/catalogue'
import { contextLabel, priceLabel } from '@/lib/ai/models'

/** What a CLI does when nobody tells it: its own choice. */
export const AUTOMATIC = ''

const isFree = (model: Model) => model.input === 0 && model.output === 0

/** The model that answers, and every other one a tap away with what it costs. */
export function ModelPicker({
  models,
  value,
  name,
  automatic = false,
  priced = true,
  onChange,
}: {
  models: readonly Model[]
  value: string
  /** The one in use, by its name (it may not be in the list any more). */
  name: string
  /** Offer to leave the choice to the program. */
  automatic?: boolean
  /** With an account of one's own nobody pays by the token. */
  priced?: boolean
  /** `null`: automatic. */
  onChange: (model: Model | null) => void
}) {
  const titleId = useId()
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const found = useMemo(() => {
    const words = normalize(query).split(' ').filter(Boolean)
    const match = models.filter((model) => {
      const text = normalize(`${model.name} ${model.id} ${isFree(model) ? 'gratis' : ''}`)
      return words.every((word) => text.includes(word))
    })
    // What costs nothing goes first; among the rest, the newest.
    return priced
      ? [...match.filter(isFree), ...match.filter((model) => !isFree(model))]
      : match
  }, [models, query, priced])

  // The one in use may be far down. Counted in rows, which are all as tall: the ones
  // off screen are not laid out yet.
  useEffect(() => {
    const box = list.current
    if (!open || !box) return
    const rows = [...box.children]
    const at = rows.findIndex((row) => row.querySelector('[aria-current]'))
    const tall = rows[0]?.clientHeight ?? 0
    if ((at + 1) * tall > box.clientHeight) box.scrollTop = at * tall - box.clientHeight / 2
  }, [open])

  function pick(model: Model | null) {
    setOpen(false)
    onChange(model)
  }
  /** The arrows go down the list from the search box, and back up to it. */
  function move(by: 1 | -1) {
    const options = [...(list.current?.querySelectorAll<HTMLElement>('button') ?? [])]
    const at = options.indexOf(document.activeElement as HTMLElement)
    const next = at + by
    if (next < 0) input.current?.focus()
    else options[Math.min(next, options.length - 1)]?.focus()
  }

  return (
    <>
      <button
        type="button"
        className="model-button"
        aria-haspopup="dialog"
        aria-label={`Modelo: ${name}. Cambiar`}
        onClick={(event) => {
          setAnchor(event.currentTarget.getBoundingClientRect())
          setQuery('')
          setOpen(true)
        }}
      >
        <span>{name}</span>
        <ChevronsUpDown aria-hidden="true" />
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        labelledBy={titleId}
        initialFocus={input}
        anchor={anchor}
        className="sm:max-w-md"
      >
        <div
          className="models"
          onKeyDown={(event) => {
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
            event.preventDefault()
            move(event.key === 'ArrowDown' ? 1 : -1)
          }}
        >
          <h2 id={titleId} className="sr-only">
            Elegir modelo
          </h2>
          <label className="models-search">
            <Search aria-hidden="true" />
            <input
              ref={input}
              data-bare
              type="search"
              aria-label="Buscar modelo"
              placeholder="Buscar modelo"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                // With nothing typed there is no first one to mean.
                if (event.key !== 'Enter' || !query.trim() || !found[0]) return
                // Or the same Enter would press the button the focus goes back to.
                event.preventDefault()
                pick(found[0])
              }}
            />
          </label>
          <p className="models-head" aria-hidden="true">
            <span>{priced ? 'US$ por millón de tokens' : null}</span>
            <span>Lee</span>
            {priced ? (
              <>
                <span>Entra</span>
                <span>Sale</span>
              </>
            ) : null}
          </p>
          <ul ref={list} data-priced={priced || undefined}>
            {automatic && !query ? (
              <li>
                <button
                  type="button"
                  aria-current={value === AUTOMATIC || undefined}
                  onClick={() => pick(null)}
                >
                  <span className="models-name">
                    Automático
                    {value === AUTOMATIC ? <Check aria-hidden="true" /> : null}
                  </span>
                </button>
              </li>
            ) : null}
            {found.map((model) => (
              <li key={model.id}>
                <button
                  type="button"
                  aria-current={model.id === value || undefined}
                  title={model.id}
                  onClick={() => pick(model)}
                >
                  <span className="models-name">
                    {model.name}
                    {model.id === value ? <Check aria-hidden="true" /> : null}
                  </span>
                  <span>{contextLabel(model.context)}</span>
                  {priced ? (
                    <>
                      <span>{priceLabel(model.input)}</span>
                      <span>{priceLabel(model.output)}</span>
                    </>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
          <p role="status" className={found.length === 0 ? 'models-none' : 'sr-only'}>
            {found.length === 0
              ? 'Ninguno se llama así'
              : query
                ? `${found.length} ${found.length === 1 ? 'modelo' : 'modelos'}`
                : null}
          </p>
        </div>
      </Modal>
    </>
  )
}
