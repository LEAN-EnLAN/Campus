// Refreshes the copy of models.dev that ships with Campus (used offline and until the
// live one arrives). `node scripts/ai-models.mjs`
import { writeFile } from 'node:fs/promises'

import { trimCatalogue } from '../src/lib/ai/catalogue.ts'
import { PROVIDER_IDS } from '../src/lib/ai/providers.ts'

const response = await fetch('https://models.dev/api.json')
if (!response.ok) throw new Error(`models.dev: ${response.status}`)
const catalogue = trimCatalogue(await response.json(), PROVIDER_IDS)
for (const id of PROVIDER_IDS) if (!catalogue[id]) throw new Error(`models.dev has no ${id}`)
// OpenRouter resells everyone: the newest are enough until the live list is here.
catalogue.openrouter = catalogue.openrouter.slice(0, 60)
await writeFile(
  new URL('../src/lib/ai/catalogue.json', import.meta.url),
  `${JSON.stringify(catalogue, null, 1)}\n`,
)
console.log(
  Object.entries(catalogue)
    .map(([id, models]) => `${id} ${models.length}`)
    .join(', '),
)
