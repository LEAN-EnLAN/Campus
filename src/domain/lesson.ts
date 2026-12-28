import { BY_MODEL } from './citations'
import { addDays } from './study-plan'
import { normalizeText } from './study-text'

/**
 * A lesson, one step at a time: the teacher asks before telling, the student tries,
 * the teacher corrects and goes on. Whoever teaches writes plain text with a few marked
 * lines, so the same lesson works with any model, and shows while it is being written.
 *
 *     PLAN: …; …; …                     the ideas of the topic, each leaning on the last
 *     RESULTADO: bien | casi | mal      about the last answer
 *     (what it has to say)
 *     IDEA: …                           which one of the plan the question is about
 *     PREGUNTA: the one question of this step
 *     A) …  B) …                        when it is a choice
 *     FIN                               the last step, instead of a question
 *     SABÉS: …; …
 *     REPASÁ: …; …
 */
export type Verdict = 'bien' | 'casi' | 'mal'

export interface LessonStep {
  verdict: Verdict | null
  text: string
  question: string | null
  options: string[]
  end: { knows: string[]; review: string[] } | null
  /** The ideas of the topic, when this step says or changes them. */
  plan: string[]
  /** The one it asks about, as whoever teaches called it. */
  idea: string | null
}

const VERDICT = /^\W*resultado\W*:\W*(bien|casi|mal)\b/
const QUESTION = /^\W*pregunta\W*:\s*/
const OPTION = /^[\s*-]*([a-e])[).]\**\s+(.+)$/i
const END = /^\W*fin\W*$/
const KNOWS = /^\W*sabes\W*:\s*/
const REVIEW = /^\W*repasa\W*:\s*/
// In capitals only: "idea:" and "plan:" are also words of a sentence.
const PLAN = /^[\s*#-]*PLAN\**\s*:\**\s*/
const IDEA = /^[\s*#-]*IDEA\**\s*:\**\s*/
const ITEM = /^\s*(?:\d+[.)]|[-*•])\s+/
/** The beginning of a mark, at the end of what has arrived: it is not shown yet. */
const MARKS = ['resultado:', 'pregunta:', 'fin', 'sabes:', 'repasa:', 'plan:', 'idea:']

const list = (text: string) =>
  text
    .split(';')
    .map((part) =>
      part
        .trim()
        .replace(/^(?:[-*]\s+|•\s*)/, '')
        .replace(/[.\s]+$/, ''),
    )
    .filter((part) => part !== '' && !/^(nada|ninguno|-)$/i.test(part))
/** More than this is a syllabus, not a lesson. */
const MOST_IDEAS = 6
const bare = (name: string) =>
  name
    .replace(ITEM, '')
    .replace(/\*\*/g, '')
    .replace(/[.\s]+$/, '')
    .trim()
function ideasIn(text: string): string[] {
  const parts = list(text)
  return parts.length > 1 ? parts : text.split(/,|→/).map((part) => part.trim())
}
const tidy = (lines: string[]) =>
  lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

/** What a step says so far. Works on an answer that is still arriving. */
export function readStep(raw: string, arriving = false): LessonStep {
  const lines = raw.split('\n')
  if (arriving) {
    const last = normalizeText(lines.at(-1) ?? '').replace(/^[\s*#]+/, '')
    if (last !== '' && MARKS.some((mark) => mark.startsWith(last))) lines.pop()
    // Half a plan would redraw the way at every word.
    else if (PLAN.test(lines.at(-1) ?? '') || IDEA.test(lines.at(-1) ?? '')) lines.pop()
  }
  const step: LessonStep = {
    verdict: null,
    text: '',
    question: null,
    options: [],
    end: null,
    plan: [],
    idea: null,
  }
  const text: string[] = []
  const question: string[] = []
  let plan: string[] = []
  let at: 'text' | 'question' | 'end' | 'plan' = 'text'
  for (const line of lines) {
    const plain = normalizeText(line)
    if (at === 'plan') {
      if (ITEM.test(line)) {
        plan.push(line)
        continue
      }
      if (line.trim() === '' && plan.length === 0) continue
      at = 'text'
    }
    const verdict = VERDICT.exec(plain)
    const option = at === 'question' ? OPTION.exec(line) : null
    if (PLAN.test(line)) {
      const said = line.replace(PLAN, '')
      plan = said.trim() ? ideasIn(said) : []
      if (plan.length === 0) at = 'plan'
    } else if (IDEA.test(line)) step.idea = bare(line.replace(IDEA, '')) || null
    else if (verdict) step.verdict = verdict[1] as Verdict
    else if (QUESTION.test(plain)) {
      at = 'question'
      // Same length as the line: the mark is cut by position.
      question.push(line.slice(QUESTION.exec(plain)![0].length).replace(/^\*\*\s*/, ''))
    } else if (END.test(plain) && question.length === 0) {
      at = 'end'
      step.end = { knows: [], review: [] }
    } else if (KNOWS.test(plain)) {
      step.end ??= { knows: [], review: [] }
      step.end.knows = list(line.slice(KNOWS.exec(plain)![0].length))
      at = 'end'
    } else if (REVIEW.test(plain)) {
      step.end ??= { knows: [], review: [] }
      step.end.review = list(line.slice(REVIEW.exec(plain)![0].length))
      at = 'end'
    } else if (option) step.options.push(option[2]!.trim())
    else if (at === 'question') question.push(line)
    else if (at === 'text') text.push(line)
  }
  if (!(arriving && at === 'plan')) {
    const names = plan.map(bare).filter(Boolean)
    // One idea is not a way.
    if (names.length > 1) step.plan = names.slice(0, MOST_IDEAS)
  }
  step.text = tidy(text)
  step.question = question.length > 0 ? tidy(question) || null : null
  // One option is not a choice.
  if (!arriving && step.options.length === 1) step.options = []
  return step
}

/** One idea of a topic, and how the last answer about it went. Null: not seen yet. */
export interface Idea {
  name: string
  verdict: Verdict | null
}

/** The place in the plan of what was called by its name, its number, or nearly so. */
function placeOf(ideas: readonly Idea[], called: string): number {
  const wanted = normalizeText(called).trim()
  const names = ideas.map((idea) => normalizeText(idea.name).trim())
  const exact = names.indexOf(wanted)
  if (exact >= 0) return exact
  if (/^\d$/.test(wanted)) return Number(wanted) <= ideas.length ? Number(wanted) - 1 : -1
  return wanted.length < 4
    ? -1
    : names.findIndex((name) => name.includes(wanted) || wanted.includes(name))
}

/**
 * The way through the topic: its ideas, how each one is going, and which one every step
 * belongs to. Nothing when whoever teaches made no plan.
 */
export function pathOf(steps: readonly LessonStep[]): { ideas: Idea[]; of: number[] } {
  const plan = steps.filter((step) => step.plan.length > 0).at(-1)?.plan ?? []
  const ideas: Idea[] = plan.map((name) => ({ name, verdict: null }))
  if (ideas.length === 0) return { ideas, of: [] }
  const of: number[] = []
  /** What the last question was about: only what was said is graded. */
  let asked = -1
  for (const step of steps) {
    if (step.verdict && asked >= 0) ideas[asked]!.verdict = step.verdict
    const place = step.idea ? placeOf(ideas, step.idea) : -1
    // A hint asks the same thing again, whether or not it says so.
    if (step.verdict || place >= 0) asked = place
    of.push(place >= 0 ? place : (of.at(-1) ?? 0))
    for (const name of step.end?.knows ?? []) {
      const at = placeOf(ideas, name)
      if (at >= 0) ideas[at]!.verdict = 'bien'
    }
    for (const name of step.end?.review ?? []) {
      const at = placeOf(ideas, name)
      if (at >= 0 && ideas[at]!.verdict !== 'mal') ideas[at]!.verdict = 'casi'
    }
  }
  return { ideas, of }
}

export const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'] as const

/** What the student can ask for instead of answering. */
export const NUDGES = [
  { id: 'no-se', label: 'No sé', says: 'No sé. Dame una pista o una pregunta más fácil.' },
  { id: 'simple', label: 'Más simple', says: 'Explicámelo más simple, con otras palabras.' },
  { id: 'ejemplo', label: 'Un ejemplo', says: 'Mostrame un ejemplo resuelto parecido.' },
] as const

/** What a lesson left: kept, so that Campus can bring the topic back in time. */
export interface LessonRecord {
  id: string
  topic: string
  subjectId: string | null
  /** The study day of the last lesson. */
  day: string
  /** How many of the answers were right; "casi" is half. */
  right: number
  answers: number
  knows: string[]
  review: string[]
  /** The map of the topic. Lessons from before there was one do not have it. */
  ideas?: Idea[]
  /** How far apart the next visit is: a place in `EVERY`. */
  rung: number
  nextOn: string
}

/** Days until the next visit. Each good lesson moves one further, a bad one starts over. */
export const EVERY = [1, 3, 7, 16, 35] as const
const GOOD = 0.75
const POOR = 0.5

export function scoreOf(verdicts: readonly (Verdict | null)[]): {
  right: number
  answers: number
} {
  const graded = verdicts.filter((v) => v !== null)
  return {
    right: graded.reduce((sum, v) => sum + (v === 'bien' ? 1 : v === 'casi' ? 0.5 : 0), 0),
    answers: graded.length,
  }
}

const same = (a: Pick<LessonRecord, 'topic' | 'subjectId'>, b: typeof a) =>
  a.subjectId === b.subjectId && normalizeText(a.topic.trim()) === normalizeText(b.topic.trim())

export const lastLesson = (
  records: readonly LessonRecord[],
  about: Pick<LessonRecord, 'topic' | 'subjectId'>,
) => records.find((record) => same(record, about)) ?? null

/** One topic is one record: a new lesson about it takes the place of the last. */
export function recordLesson(
  records: readonly LessonRecord[],
  lesson: Omit<LessonRecord, 'rung' | 'nextOn'>,
): LessonRecord[] {
  const before = lastLesson(records, lesson)
  const share = lesson.answers === 0 ? 0 : lesson.right / lesson.answers
  const rung =
    share < POOR
      ? 0
      : before
        ? Math.min(EVERY.length - 1, before.rung + (share >= GOOD ? 1 : 0))
        : share >= GOOD
          ? 1
          : 0
  // What was not touched this time is known as well as it was.
  const known = before?.ideas ?? []
  const ideas = lesson.ideas?.length
    ? lesson.ideas.map((idea) => ({
        ...idea,
        verdict:
          idea.verdict ??
          known.find((k) => normalizeText(k.name) === normalizeText(idea.name))?.verdict ??
          null,
      }))
    : known
  return [
    {
      ...lesson,
      ...(ideas.length > 0 ? { ideas } : {}),
      id: before?.id ?? lesson.id,
      rung,
      nextOn: addDays(lesson.day, EVERY[rung]!),
    },
    ...records.filter((record) => record !== before),
  ]
}

/** What is due first; the rest, by its day. */
export const byDue = (records: readonly LessonRecord[]) =>
  [...records].sort((a, b) => a.nextOn.localeCompare(b.nextOn))
/** The topics by the subject they are of, the one with something due first; the loose ones last. */
export function bySubject(
  records: readonly LessonRecord[],
): { subjectId: string | null; topics: LessonRecord[] }[] {
  const groups = new Map<string | null, LessonRecord[]>()
  for (const record of byDue(records))
    groups.set(record.subjectId, [...(groups.get(record.subjectId) ?? []), record])
  return [...groups]
    .map(([subjectId, topics]) => ({ subjectId, topics }))
    .sort((a, b) => Number(a.subjectId === null) - Number(b.subjectId === null))
}
export const isDue = (record: LessonRecord, today: string) => record.nextOn <= today

/** The lesson as a note of the student's own. */
export function lessonNote(
  topic: string,
  steps: readonly { step: LessonStep; answer: string | null }[],
): string {
  const end = steps.at(-1)?.step.end
  const bullets = (title: string, items: readonly string[] = []) =>
    items.length > 0 ? [`## ${title}`, '', ...items.map((item) => `- ${item}`), ''] : []
  return [
    `${BY_MODEL}# ${topic}`,
    '',
    ...bullets('Lo sé', end?.knows),
    ...bullets('Para repasar', end?.review),
    '## La clase',
    '',
    ...steps.flatMap(({ step, answer }) =>
      [
        step.text,
        step.question ? `**${step.question}**` : '',
        step.options.map((option, i) => `${OPTION_LETTERS[i]}) ${option}`).join('  \n'),
        answer ? `> ${answer}` : '',
      ].flatMap((part) => (part ? [part, ''] : [])),
    ),
  ].join('\n')
}
