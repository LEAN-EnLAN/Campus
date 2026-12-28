/**
 * models.dev, cut down to what Campus shows and uses. No imports: the script that
 * refreshes the bundled copy (`scripts/ai-models.mjs`) runs this same file.
 */
export interface Model {
  id: string
  name: string
  /** Tokens it can read at once. */
  context: number
  /** US$ per million tokens, in and out. `null`: not published. */
  input: number | null
  output: number | null
  released: string
  /** It can be asked to think little, which is all a question about a week needs. */
  low: boolean
}
export type Catalogue = Partial<Record<string, Model[]>>

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
const amount = (value: unknown) => (typeof value === 'number' ? value : null)

/** Made for something else, or cannot be asked this way. */
const NOT_FOR_THIS = /healthcare|safeguard|deep-research|codex|realtime|audio|search|embed/i

function read(value: unknown): Model | null {
  const model = record(value)
  const { id, name } = model
  const output = record(model.modalities).output
  const context = amount(record(model.limit).context)
  if (typeof id !== 'string' || typeof name !== 'string' || !context) return null
  // Campus answers with tools: without them it would be guessing the student's data.
  if (model.tool_call !== true || model.status === 'deprecated') return null
  if (!Array.isArray(output) || output.length !== 1 || output[0] !== 'text') return null
  if (NOT_FOR_THIS.test(id)) return null
  const options: unknown[] = Array.isArray(model.reasoning_options)
    ? model.reasoning_options
    : []
  return {
    id,
    name,
    context,
    input: amount(record(model.cost).input),
    output: amount(record(model.cost).output),
    released: typeof model.release_date === 'string' ? model.release_date : '',
    low: options.some((option) => {
      const { type, values } = record(option)
      return type === 'effort' && Array.isArray(values) && values.includes('low')
    }),
  }
}

/** Newest first. Whatever is not understood is left out, never guessed. */
export function trimCatalogue(raw: unknown, providers: readonly string[]): Catalogue {
  const all = record(raw)
  const out: Catalogue = {}
  for (const id of providers) {
    const models = Object.values(record(record(all[id]).models))
      .map(read)
      .filter((model): model is Model => model !== null)
      .sort((a, b) => b.released.localeCompare(a.released) || a.name.localeCompare(b.name))
    if (models.length > 0) out[id] = models
  }
  return out
}
