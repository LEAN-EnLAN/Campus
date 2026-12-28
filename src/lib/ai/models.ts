import { useQuery } from '@tanstack/react-query'

import { trimCatalogue, type Catalogue, type Model } from './catalogue'
import { PROVIDER_IDS, PROVIDERS, type ProviderId } from './providers'

/**
 * Which models there are, from models.dev: a public list, asked for without saying
 * anything about the student. The copy that ships with Campus holds until it answers,
 * and when it does not.
 */
export const MODELS_URL = 'https://models.dev/api.json'
const DAY = 24 * 60 * 60_000

export async function bundledCatalogue(): Promise<Catalogue> {
  return (await import('./catalogue.json')).default
}

export async function liveCatalogue(signal?: AbortSignal): Promise<Catalogue> {
  const response = await fetch(MODELS_URL, { signal, credentials: 'omit' })
  if (!response.ok) throw new Error(`models.dev: ${response.status}`)
  const live = trimCatalogue(await response.json(), PROVIDER_IDS)
  if (Object.keys(live).length === 0) throw new Error('models.dev: nothing readable')
  return live
}

/** Only where models are chosen: nothing is downloaded on the way to anywhere else. */
export function useCatalogue(): Catalogue {
  const bundled = useQuery({
    queryKey: ['ai-models', 'bundled'],
    queryFn: bundledCatalogue,
    staleTime: Infinity,
  })
  const live = useQuery({
    queryKey: ['ai-models', 'live'],
    queryFn: ({ signal }) => liveCatalogue(signal),
    staleTime: DAY,
    gcTime: DAY,
    retry: false,
  })
  return { ...bundled.data, ...live.data }
}

export function preferredModel(id: ProviderId, models: readonly Model[]): Model | null {
  for (const wanted of PROVIDERS[id].prefer) {
    const found = models.find((model) => model.id === wanted)
    if (found) return found
  }
  return models[0] ?? null
}

/** "1 M", "128 K". */
export function contextLabel(tokens: number): string {
  // Whoever runs it did not say.
  if (tokens === 0) return ''
  if (tokens >= 1_000_000) return `${Math.round(tokens / 1_000_000)} M`
  return `${Math.round(tokens / 1000)} K`
}

const PRICE = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 })
/** US$ per million tokens. */
export const priceLabel = (price: number | null): string =>
  price === null ? '–' : price === 0 ? 'Gratis' : PRICE.format(price)
