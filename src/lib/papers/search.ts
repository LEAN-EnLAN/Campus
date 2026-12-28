import { isAbout, webAddress, type Found } from '@/domain/research'

/**
 * The open indexes anybody can ask without an account: Crossref (what journals publish,
 * SciELO and Redalyc included), Europe PMC (health and biology) and Wikipedia. The answer
 * of a model may be wrong; that these exist, no.
 */
const WAIT = 12_000
const LONGEST = 1800
const BREATH = 1100

async function ask(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(WAIT)]),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

type Json = { [key: string]: Json } & Json[] & string & number
/** What comes from outside has any shape; what is missing is undefined, not a crash. */
const at = (value: unknown, ...path: (string | number)[]): unknown =>
  path.reduce<unknown>(
    (now, key) =>
      typeof now === 'object' && now !== null ? (now as Json)[key as keyof Json] : undefined,
    value,
  )
const text = (value: unknown) => (typeof value === 'string' ? value : '')
const many = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

/** Abstracts come with the marks of the journal's own XML. */
const plain = (value: unknown) => {
  const spaced = text(value).replace(/<\/(jats:)?(title|p|sec)>/gi, '$& ')
  const page = new DOMParser().parseFromString(spaced, 'text/html')
  return (page.body.textContent ?? '')
    .replace(/\s+/g, ' ')
    .replace(/^(abstract|resumen|summary)[:.\s]+/i, '')
    .trim()
    .slice(0, LONGEST)
}
const line = (...parts: unknown[]) =>
  parts.filter((part) => part !== undefined && part !== '' && part !== null).join(' · ') || null
const people = (names: string[]) =>
  names.length > 3 ? `${names[0]} y otros` : names.filter(Boolean).join(', ')

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
let queue = Promise.resolve()
/** Crossref answers one question at a time to who does not sign in, and hangs up on two. */
function inLine<T>(job: () => Promise<T>, signal: AbortSignal): Promise<T> {
  const turn = queue.then(async () => {
    // What was called off does not keep the next one waiting.
    signal.throwIfAborted()
    try {
      return await job()
    } catch {
      signal.throwIfAborted()
      await pause(BREATH)
      return job()
    }
  })
  queue = turn.then(
    () => undefined,
    () => undefined,
  )
  return turn
}

async function crossref(query: string, most: number, signal: AbortSignal): Promise<Found[]> {
  const url = new URL('https://api.crossref.org/works')
  url.search = String(
    new URLSearchParams({
      'query.bibliographic': query,
      filter: 'has-abstract:true',
      rows: String(most),
      select: 'DOI,title,abstract,author,issued,container-title,updated-by',
    }),
  )
  return many(at(await ask(url.href, signal), 'message', 'items')).flatMap((item) => {
    const link = webAddress(`https://doi.org/${text(at(item, 'DOI'))}`)
    const title = plain(at(item, 'title', 0))
    const says = plain(at(item, 'abstract'))
    if (!link || !title || !says) return []
    const names = many(at(item, 'author')).map((one) => text(at(one, 'family')))
    const year = at(item, 'issued', 'date-parts', 0, 0)
    return [
      {
        title,
        url: link,
        text: says,
        about: line(people(names), year, plain(at(item, 'container-title', 0))),
        retracted: many(at(item, 'updated-by')).some((one) =>
          /retract|withdraw|removal/i.test(text(at(one, 'type'))),
        ),
      },
    ]
  })
}

async function europePmc(query: string, most: number, signal: AbortSignal): Promise<Found[]> {
  const url = new URL('https://www.ebi.ac.uk/europepmc/webservices/rest/search')
  url.search = String(
    new URLSearchParams({
      query: `${query} HAS_ABSTRACT:y`,
      format: 'json',
      resultType: 'core',
      pageSize: String(most),
    }),
  )
  return many(at(await ask(url.href, signal), 'resultList', 'result')).flatMap((item) => {
    const doi = text(at(item, 'doi'))
    const link = webAddress(
      doi
        ? `https://doi.org/${doi}`
        : `https://europepmc.org/article/${text(at(item, 'source'))}/${text(at(item, 'id'))}`,
    )
    const title = plain(at(item, 'title')).replace(/\.$/, '')
    const says = plain(at(item, 'abstractText'))
    if (!link || !title || !says) return []
    const names = many(at(item, 'authorList', 'author')).map((a) => text(at(a, 'lastName')))
    return [
      {
        title,
        url: link,
        text: says,
        about: line(
          people(names),
          text(at(item, 'pubYear')),
          text(at(item, 'journalInfo', 'journal', 'title')),
        ),
        retracted: many(at(item, 'pubTypeList', 'pubType')).some((type) =>
          /^retracted/i.test(text(type)),
        ),
      },
    ]
  })
}

async function wikipedia(query: string, signal: AbortSignal): Promise<Found[]> {
  const url = new URL('https://es.wikipedia.org/w/api.php')
  url.search = String(
    new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrsearch: query,
      gsrlimit: '2',
      prop: 'extracts|info',
      exintro: '1',
      explaintext: '1',
      inprop: 'url',
      format: 'json',
      formatversion: '2',
      origin: '*',
    }),
  )
  return many(at(await ask(url.href, signal), 'query', 'pages')).flatMap((page) => {
    const link = webAddress(text(at(page, 'fullurl')))
    const says = plain(at(page, 'extract'))
    const title = text(at(page, 'title'))
    return link && says && title
      ? [{ title, url: link, text: says, about: 'Wikipedia', retracted: false }]
      : []
  })
}

export interface Papers {
  found: Found[]
  /** Nobody answered: it is not that there is nothing written about it. */
  offline: boolean
}

/** What the indexes have on a search. One that does not answer does not stop the others. */
export async function searchPapers(
  query: string,
  signal: AbortSignal,
  most = 4,
): Promise<Papers> {
  const answers = await Promise.allSettled([
    inLine(() => crossref(query, most, signal), signal),
    europePmc(query, most, signal),
    wikipedia(query, signal),
  ])
  const lists = answers.map((one) => (one.status === 'fulfilled' ? one.value : []))
  // The best of each before the second of any.
  const longest = Math.max(...lists.map((one) => one.length))
  const found = Array.from({ length: longest }, (_, i) => lists.map((one) => one[i]))
    .flat()
    .filter((one) => one !== undefined)
    .filter((one) => isAbout(query, one))
  return { found, offline: answers.every((one) => one.status === 'rejected') }
}
