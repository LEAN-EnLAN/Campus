import { citedIn, searchesAsked } from '@/domain/citations'
import { readable } from '@/domain/piece-code'
import { isAllWell, readPlan, readSources, worthKeeping, type Found } from '@/domain/research'
import { searchPapers } from '@/lib/papers/search'
import type { Passage } from '@/lib/sources/client'

import type { Entry, LookUp } from './answer'
import { CHECK_MESSAGE, NOTHING, planMessage, WEB_MESSAGE, writeMessage } from './researcher'

/** A model on this computer has less room to read in. */
const MOST = { all: 24, few: 9 }
const FEW_LETTERS = 1000

const asPassage = ({ title, url, text, about }: Found): Passage => ({
  path: url,
  title,
  page: null,
  heading: about,
  text,
})

/** What a follow-up question looks in. */
export const lookOutside: LookUp = async (query, most) => {
  const { found } = await searchPapers(query, new AbortController().signal, most)
  return worthKeeping(found).slice(0, most).map(asPassage)
}

/**
 * From a question to a report: a plan, what is published about it, the report, and a look
 * at every citation. Each step is a message, so none can be skipped by whoever writes.
 */
export async function investigate(
  question: string,
  {
    subject,
    signal,
    say,
    add,
    few,
    web,
    patch,
  }: {
    subject: string | null
    signal: AbortSignal
    say: (
      message: string,
      show: ((raw: string) => void) | null,
      opens?: (what: string) => void,
    ) => Promise<string>
    add: (found: readonly Passage[]) => { fresh: Passage[] }
    /** Not much room: fewer sources, and shorter. */
    few: boolean
    /** Whoever writes can also go out to look. */
    web: boolean
    patch: (change: Partial<Entry>) => void
  },
): Promise<void> {
  patch({ stage: 1 })
  const plan = readPlan(await say(planMessage(question, subject), null), question)
  if (signal.aborted) return

  patch({ stage: 2, plan: plan.questions, looking: plan.searches.join(', ') })
  const opened: string[] = []
  const [papers, pages] = await Promise.all([
    Promise.all(plan.searches.map((query) => searchPapers(query, signal))),
    // The indexes are enough to go on with: failing here is not failing.
    web
      ? say(WEB_MESSAGE, null, (what) => opened.push(what)).catch(() => '')
      : Promise.resolve(''),
  ])
  if (signal.aborted) return
  // The first of each search before the second of any.
  const longest = Math.max(...papers.map((one) => one.found.length))
  const mixed = Array.from({ length: longest }, (_, i) => papers.map((one) => one.found[i]))
    .flat()
    .filter((one) => one !== undefined)
  const kept = worthKeeping([...readSources(pages, opened), ...mixed])
    .slice(0, few ? MOST.few : MOST.all)
    .map((one) => (few ? { ...one, text: one.text.slice(0, FEW_LETTERS) } : one))
  if (kept.length === 0) {
    if (papers.every((one) => one.offline))
      throw new Error('No pudimos conectarnos con los buscadores. Fijate si tenés internet.')
    return patch({ text: NOTHING, looking: null, stage: null, state: 'done' })
  }
  const { fresh } = add(kept.map(asPassage))

  patch({ stage: 3, looking: '' })
  const draft = await say(writeMessage(fresh), (raw) => patch({ text: raw.trimStart() }))
  if (signal.aborted) return
  if (!draft || searchesAsked(draft))
    return patch({ state: 'error', error: 'No llegó nada. Probá de nuevo.', stage: null })

  patch({ stage: 4, text: draft })
  // It is already on the screen: a look that fails takes nothing away.
  const checked = await say(CHECK_MESSAGE, null).catch(() => '')
  if (signal.aborted) return
  const cites = (text: string) => citedIn(readable(text), fresh.length).length
  const better = !isAllWell(checked) && checked.length > draft.length / 2 && cites(checked) > 0
  patch({ text: better ? checked : draft, looking: null, stage: null, state: 'done' })
}
