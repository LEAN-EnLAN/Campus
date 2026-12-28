import { Link } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { ErrorState, LoadingRows } from '@/components/empty-state'
import { FocusOrb, type FocusOrbState } from '@/components/art/focus-orb'
import { ArtIcon } from '@/components/art/icon'
import { GlassFill } from '@/components/glass/glass'
import {
  QuickCapture,
  type QuickCaptureInitialValues,
  type QuickCaptureValues,
} from '@/components/quick-capture'
import { Button } from '@/components/ui/button'
import { dateSentence } from '@/domain/capture-intake'
import { dayMessage, durationLabel, greetingAt } from '@/domain/day-message'
import { byDue, isDue, type LessonRecord } from '@/domain/lesson'
import {
  addGoal,
  addSession,
  changeGoal,
  removeSession,
  setPreferences,
} from '@/domain/study-data'
import {
  amountPerBlock,
  breakAfter,
  estimateNight,
  studyEdge,
  usualNight,
} from '@/domain/study-edge'
import { exampleDate, looksLikeGoal, matchSubject, parseIntake } from '@/domain/study-intake'
import { methodFor } from '@/domain/study-methods'
import {
  amountAfter,
  formatQuota,
  goalToday,
  orderGoals,
  recentNights,
  replanOptions,
  studyDayOf,
  type BlockFeeling,
  type GoalToday,
  type Replan,
  type StudyGoal,
} from '@/domain/study-plan'
import { localDay } from '@/domain/search'
import { unitFor } from '@/domain/study-text'
import { parseTaking } from '@/domain/taking-intake'
import type { AcademicItem } from '@/domain/types'
import { useToast } from '@/components/toast'
import { useAcademicPlan } from '@/features/academic/queries'
import { AgendaLists } from '@/features/items/agenda-lists'
import { heardItem } from '@/features/items/heard-item'
import { useAcademicItems, useCreateAcademicItem } from '@/features/items/queries'
import { buildToday } from '@/features/items/today-model'
import { useSharedCapture } from '@/features/items/use-shared-capture'
import { useRadar } from '@/features/radar/use-radar'
import { bringPlan, broughtPlan } from '@/lib/demo/brought-plan'
import { morph } from '@/lib/motion/morph'
import { useRequiresAccount } from '@/lib/runtime/identity'
import { useTheme } from '@/lib/theme/theme-context'
import { countLabel, plural } from '@/lib/text/plural'

import { agentContext } from './agent-context'
import { AskBox } from './ask-box'
import { BlockReview } from './block-review'
import { FirstRun } from './first-run'
import { HeardDate, HeardTaking, type HeardWay } from './heard'
import { PlanCard, type PlanDraft } from './plan-card'
import { clock, studiedMs, useBlock, type Block } from './use-block'
import { useStudy } from './use-study'

const ORB = '.hoy-orb .art-orb'

const NO_ITEMS: readonly AcademicItem[] = []
const dayFormat = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric' })
const dateFormat = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'numeric' })
const shortDate = (day: string) => dateFormat.format(new Date(`${day}T12:00:00`))

/**
 * Hoy: one number, one button, and one box to say what comes next.
 *
 * The screen decides nothing on its own: the number, the block length, the order
 * and the words about free time all come from `src/domain`.
 */
export function TodayScreen({
  question = '',
}: {
  /** Already in the box when it opens: asked from the search. */
  question?: string
} = {}) {
  const study = useStudy()
  const plan = useAcademicPlan()
  const itemsQuery = useAcademicItems()
  const createItem = useCreateAcademicItem()
  const theme = useTheme()
  const toast = useToast()
  const block = useBlock()
  const [captureOpen, setCaptureOpen] = useState(false)
  /** The form open on a sentence of the box, to change what was understood. */
  const [prefill, setPrefill] = useState<QuickCaptureInitialValues | null>(null)
  /** What was said of a block that could not be written down: it is asked again with it. */
  const [refused, setRefused] = useState<{ startedAt: string; amount: number } | null>(null)
  const [draft, setDraft] = useState(question)
  const [proposal, setProposal] = useState<PlanDraft | null>(null)
  const [editing, setEditing] = useState<StudyGoal | null>(null)
  const [chosenGoal, setChosenGoal] = useState<string | null>(null)

  const items = itemsQuery.data ?? NO_ITEMS
  const requiresAccount = useRequiresAccount()
  const radar = useRadar({
    items,
    subjects: plan.views,
    prerequisitesKnown: plan.prerequisitesKnown,
    dataUpdatedAt: itemsQuery.dataUpdatedAt,
  })
  // A link someone shared (`/add`) opens the capture form here, prefilled.
  const shared = useSharedCapture({
    subjects: plan.views,
    // With an account and no carrera yet, the way is to choosing one: it waits.
    ready: !plan.isLoading && (plan.hasContext || !requiresAccount),
  })

  const { goals, sessions, preferences } = study.data
  const now = radar.now
  const today = studyDayOf(now)
  const night = preferences.part === 'night'
  const [one, many] = night ? ['noche', 'noches'] : ['día', 'días']

  const { bringBack } = block
  useEffect(() => bringBack(goals.map((g) => g.id)), [bringBack, goals, block.block])

  // A block of another folder goes on there: here there is no plan to show it on.
  const sitting = goals.some((g) => g.id === block.block?.goalId) ? block.block : null
  const phase = sitting?.phase ?? null
  const inBlock = phase === 'break' ? null : (sitting?.goalId ?? null)
  const list = orderGoals(
    goals
      .filter((g) => !g.archived || g.id === inBlock)
      .map((g) => goalToday(g, sessions, today))
      .filter((g) => g.state !== 'finished' || g.doneToday > 0 || g.goal.id === inBlock),
  )
  const activeId = inBlock ?? chosenGoal ?? sitting?.goalId
  const current = list.find((g) => g.goal.id === activeId) ?? list[0] ?? null
  const others = list.filter((g) => g !== current)
  const edge = studyEdge(sessions)
  const estimate = current ? estimateNight(sessions, current.goal.id, current.left, edge) : null
  // What is left fits in one go: the ball says exactly that, not the usual block.
  const oneGo = estimate?.blocks === 1
  const blockMinutes = oneGo ? Math.max(1, estimate.minutes) : edge.minutes
  const perBlock = !current
    ? null
    : oneGo
      ? current.left
      : amountPerBlock(sessions, current.goal.id, current.left, edge)

  // Each step replaces the last one in place: start it from its top, and if what had the
  // focus went with it, from what the step is about.
  const step = `${phase}-${proposal || editing ? 'card' : ''}`
  const lastStep = useRef(step)
  useEffect(() => {
    if (lastStep.current === step) return
    lastStep.current = step
    window.scrollTo({ top: 0 })
    if (document.activeElement && document.activeElement !== document.body) return
    document
      .querySelector<HTMLElement>('#hoy-number, .hoy .composer textarea')
      ?.focus({ preventScroll: true })
  }, [step])
  const focusing = phase === 'running' || phase === 'paused'
  const night14 = recentNights(sessions, today)
  const studied = night14.filter((n) => n.studied).length
  const method = methodFor(
    current?.goal ?? null,
    new Set(sessions.filter((s) => s.day < today).map((s) => s.day)).size,
  )

  const agenda = buildToday(items, now)
  // The first one is the one that gets said: what is today goes before what already passed.
  const pressing = [
    ...agenda.today.map((e) => ({ title: e.item.title, daysLeft: 0 })),
    ...agenda.overdue.map((e) => ({ title: e.item.title, daysLeft: -1 })),
    ...agenda.upcoming.map((e) => ({ title: e.item.title, daysLeft: e.daysLeft })),
  ].filter((e) => e.daysLeft <= 3)
  const message = dayMessage({
    now,
    slots: preferences.week,
    travel: preferences.travel,
    startsAt: preferences.hours?.from,
    left:
      current && current.left > 0 ? { amount: current.left, unit: current.goal.unit } : null,
    cushion: list.length > 0 ? Math.min(...list.map((g) => g.cushion)) : null,
    pressing,
  })

  const tonight = list.reduce(
    (sum, g) => sum + (estimateNight(sessions, g.goal.id, g.left, edge)?.minutes ?? 0),
    0,
  )
  const usual = usualNight(sessions)

  function submit(text: string): boolean {
    if (!looksLikeGoal(text, today)) return false
    const intake = parseIntake(text, today)
    const subject = matchSubject(intake.title, plan.views)
    setEditing(null)
    setProposal({
      title: intake.title || (subject?.name ?? ''),
      unit: intake.unit,
      total: intake.total,
      dueOn: intake.dueOn,
      subjectId: subject?.id ?? null,
    })
    return true
  }

  /** A date or the subjects of the term, said in the box: shown before anything is saved. */
  function confirm(text: string, way: HeardWay) {
    const sentence = dateSentence(text, localDay(now.toISOString()))
    if (sentence !== null) {
      const { heard, values } = heardItem(sentence, now, plan.views)
      return (
        <HeardDate
          key={text}
          heard={heard}
          title={values.title}
          onAdd={async () => {
            try {
              await createItem.mutateAsync(values)
              return true
            } catch {
              toast.show({ tone: 'error', message: 'No pudimos guardarlo. Probá de nuevo.' })
              return false
            }
          }}
          onEdit={() => {
            way.close()
            setPrefill(values)
            openCapture()
          }}
          way={way}
        />
      )
    }
    const taking = parseTaking(text, plan.views)
    return taking && <HeardTaking key={text} taking={taking} way={way} />
  }

  function startBlock(goalId: string) {
    setChosenGoal(goalId)
    morph(ORB, () => block.start(goalId, blockMinutes))
  }

  async function saveBlock(amount: number, feeling: BlockFeeling) {
    const b = sitting
    if (!b || b.phase !== 'asking') return
    const minutes = Math.max(1, Math.round(b.doneMs / 60_000))
    const session = {
      // The same block is always the same session, however many times it is sent.
      id: `${b.goalId}@${b.startedAt}`,
      goalId: b.goalId,
      day: studyDayOf(new Date(b.startedAt)),
      startedAt: b.startedAt,
      minutes,
      amount,
      feeling,
    }
    const saved = study.change(addSession(session))
    const goal = list.find((g) => g.goal.id === b.goalId)
    const blocksToday = sessions.filter((s) => s.day === session.day).length + 1
    if (goal && goal.left - amount > 0) block.rest(b.goalId, breakAfter(minutes, blocksToday))
    else {
      block.clear()
      setChosenGoal(null)
    }
    // It moves on at once, and comes back to the question if the folder refused it.
    if (!(await saved)) {
      setRefused({ startedAt: b.startedAt, amount })
      return block.restore(b)
    }
    toast.show({
      message: `Anotado: ${amount} en ${minutes} min.`,
      action: {
        label: 'Deshacer',
        onAction: () => void study.change(removeSession(session.id)),
      },
    })
  }

  function replan(goal: StudyGoal, option: Replan) {
    void study.change(changeGoal(goal.id, option.change))
  }

  async function handleCapture(values: QuickCaptureValues) {
    try {
      await createItem.mutateAsync(values)
      setCaptureOpen(false)
      // What was typed in the box is a date now.
      if (prefill) setDraft('')
      setPrefill(null)
      if (shared.open) shared.saved()
    } catch {
      // Keep the student's draft open; the mutation error appears in the form.
    }
  }
  function openCapture() {
    if (createItem.isPending) return
    createItem.reset()
    setCaptureOpen(true)
  }

  const capture = (
    <QuickCapture
      open={captureOpen || shared.open}
      onOpenChange={(open) => {
        setCaptureOpen(open)
        if (open) return
        setPrefill(null)
        shared.dismiss()
      }}
      initialValues={prefill ?? shared.initialValues}
      subjects={plan.views}
      items={items}
      onSubmit={handleCapture}
      isPending={createItem.isPending}
      error={createItem.error instanceof Error ? createItem.error.message : null}
    />
  )

  if (study.isLoading) return <LoadingRows rows={5} />
  if (study.error) return <ErrorState error={study.error} onRetry={study.refetch} />

  if (!preferences.ready) {
    return (
      <>
        <FirstRun
          preferences={preferences}
          onDone={(change) => {
            const brought = broughtPlan(today)
            const own = brought && {
              ...brought,
              id: crypto.randomUUID(),
              subjectId: null,
              createdAt: new Date().toISOString(),
            }
            bringPlan(null)
            void study.change((data) => {
              const next = setPreferences(change)(data)
              return own && next.goals.length === 0 ? addGoal(own)(next) : next
            })
            // Nobody wants a white screen at midnight. Only if they never chose.
            if (change.part === 'night' && theme.preference === 'system')
              theme.setPreference('dark')
          }}
        />
        {capture}
      </>
    )
  }

  const simple = preferences.simple
  const quiet = simple || focusing || phase === 'asking'
  const how =
    phase === 'break'
      ? 'Parate un rato.'
      : current && howLine({ current, today, estimate, oneGo, one, many })

  return (
    <div className="hoy" data-focus={focusing || undefined} data-simple={simple || undefined}>
      <header className="hoy-top">
        <div>
          <p className="hoy-greeting display">
            {greetingAt(now)} <small>{dayFormat.format(now).replace(',', '')}</small>
          </p>
          {message.text && phase === null ? (
            <p className="hoy-message" data-rest={message.rest || undefined}>
              {message.text}
            </p>
          ) : null}
        </div>
        {!focusing ? (
          <button
            type="button"
            className="quiet-link"
            onClick={() => void study.change(setPreferences({ simple: !preferences.simple }))}
          >
            {preferences.simple ? 'Ver todo' : 'Modo simple'}
          </button>
        ) : null}
      </header>

      {sitting?.phase === 'asking' && current ? (
        <BlockReview
          key={sitting.startedAt}
          minutes={Math.max(1, Math.round(sitting.doneMs / 60_000))}
          unit={current.goal.unit}
          suggested={
            refused?.startedAt === sitting.startedAt
              ? refused.amount
              : Math.min(
                  current.left || current.remaining,
                  perBlock ?? Math.max(1, Math.round((current.left || current.quota) / 2)),
                )
          }
          max={current.remaining}
          onSave={(amount, feeling) => void saveBlock(amount, feeling)}
          onDiscard={block.clear}
        />
      ) : current && !proposal && !editing ? (
        <section
          className={focusing ? 'hoy-hero' : 'hoy-hero glass'}
          aria-labelledby="hoy-number"
        >
          {focusing ? null : <GlassFill />}
          <div className="hoy-say">
            <HeroNumber
              current={current}
              today={today}
              night={night}
              allDone={list.every((g) => g.left === 0)}
            />
            {focusing ? (
              <p className="hoy-method-now">{method.now}</p>
            ) : how ? (
              <p className="hoy-how">{how}</p>
            ) : null}
          </div>
          <div className="hoy-orb">
            <Orb
              block={sitting}
              now={block.now}
              edge={blockMinutes}
              left={current.left}
              target={current.target}
              doneToday={current.doneToday}
              onStart={() => startBlock(current.goal.id)}
              onToggle={block.toggle}
            />
            {focusing ? (
              <Button variant="ghost" onClick={() => morph(ORB, block.finish)}>
                Terminar acá
              </Button>
            ) : null}
          </div>
        </section>
      ) : !proposal && !editing ? (
        <section className="hoy-empty">
          <h1 className="display">¿Qué tenés que estudiar?</h1>
          <Examples today={today} onPick={(text) => submit(text)} />
        </section>
      ) : null}

      {current &&
      !quiet &&
      !proposal &&
      !editing &&
      (current.state === 'does-not-fit' ||
        // On the day itself there is nothing left to plan.
        (current.state === 'past-due' && current.goal.dueOn < today)) ? (
        <ReplanCard
          current={current}
          one={one}
          onPick={(option) => replan(current.goal, option)}
          onArchive={() => void study.change(changeGoal(current.goal.id, { archived: true }))}
        />
      ) : null}

      {proposal || editing ? (
        <PlanCard
          key={editing?.id ?? `${proposal?.title}-${proposal?.total}-${proposal?.dueOn}`}
          draft={editing ?? proposal!}
          startsOn={editing?.startsOn ?? today}
          night={night}
          subjectName={
            plan.subjectById.get((editing ?? proposal)?.subjectId ?? '')?.name ?? null
          }
          submitLabel={editing ? 'Guardar cambios' : 'Crear plan'}
          onCancel={() => {
            setProposal(null)
            setEditing(null)
          }}
          onSubmit={(values) => {
            if (editing) void study.change(changeGoal(editing.id, values))
            else {
              const id = crypto.randomUUID()
              void study.change(
                addGoal({
                  ...values,
                  id,
                  startsOn: today,
                  createdAt: new Date().toISOString(),
                }),
              )
              setChosenGoal(id)
            }
            setProposal(null)
            setEditing(null)
          }}
        />
      ) : null}

      {focusing || phase === 'asking' ? null : (
        <AskBox
          value={draft}
          onChange={setDraft}
          exampleDate={exampleDate(today)}
          onPlan={submit}
          confirm={confirm}
          hasDay={list.length > 0 || items.some((item) => item.status === 'open')}
          compact={simple}
          autoFocus={question !== ''}
          context={() =>
            agentContext({
              now,
              list,
              edge: edge.minutes,
              agenda,
              plan,
              items,
            })
          }
        />
      )}

      {quiet ? null : (
        <div className="hoy-more">
          <DueLessons lessons={study.data.lessons} today={today} />
          {current ? (
            <section aria-labelledby="hoy-plans">
              <h2 id="hoy-plans" className="display">
                Tus planes
              </h2>
              <ul className="plans pane pane-rows">
                {[current, ...others].map((g) => (
                  <PlanRow
                    key={g.goal.id}
                    plan={g}
                    selected={g === current}
                    onPick={() => setChosenGoal(g.goal.id)}
                    onEdit={() => {
                      setProposal(null)
                      setEditing(g.goal)
                    }}
                    onArchive={() => {
                      void study.change(changeGoal(g.goal.id, { archived: true }))
                      toast.show({
                        message: `Sacaste ${g.goal.title}.`,
                        action: {
                          label: 'Deshacer',
                          onAction: () =>
                            void study.change(changeGoal(g.goal.id, { archived: false })),
                        },
                      })
                    }}
                  />
                ))}
              </ul>
              {usual !== null && tonight > usual * 1.5 ? (
                <p className="hoy-warning">
                  Todo junto son {durationLabel(tonight)}, y venís haciendo{' '}
                  {durationLabel(Math.round(usual))}.
                </p>
              ) : null}
            </section>
          ) : null}

          {sessions.length > 0 ? (
            <section aria-labelledby="hoy-nights" className="nights pane">
              <h2 id="hoy-nights" className="display">
                {studied} de 14 {many}
              </h2>
              <Nights nights={night14} />
            </section>
          ) : null}

          {current ? (
            <section aria-labelledby="hoy-method" className="method pane">
              <h2 id="hoy-method" className="display">
                {method.name}
              </h2>
              <p>{method.now}</p>
            </section>
          ) : null}

          <section aria-labelledby="hoy-dates" className="hoy-dates">
            <div className="hoy-dates-head">
              <h2 id="hoy-dates" className="display">
                Fechas
              </h2>
              <button type="button" className="quiet-link" onClick={openCapture}>
                Agregar fecha
              </button>
            </div>
            {itemsQuery.error ? (
              <ErrorState
                error={itemsQuery.error as Error}
                onRetry={() => void itemsQuery.refetch()}
              />
            ) : itemsQuery.isLoading || plan.isLoading ? (
              <LoadingRows rows={3} />
            ) : (
              <AgendaLists
                items={items}
                subjects={plan.views}
                radar={radar}
                onCapture={openCapture}
              />
            )}
          </section>
        </div>
      )}
      {capture}
    </div>
  )
}

/** What was learned some days ago and is about to be forgotten. */
function DueLessons({ lessons, today }: { lessons: readonly LessonRecord[]; today: string }) {
  const due = byDue(lessons).filter((lesson) => isDue(lesson, today))
  if (due.length === 0) return null
  return (
    <Link to="/aprender" className="hoy-due pane group">
      <ArtIcon name="aprender" active />
      <span>
        Para repasar: <strong>{due.map((lesson) => lesson.topic).join(', ')}</strong>
      </span>
      <ArrowRight aria-hidden="true" />
    </Link>
  )
}

function HeroNumber({
  current,
  today,
  night,
  allDone,
}: {
  current: GoalToday
  today: string
  night: boolean
  allDone: boolean
}) {
  const { goal, left, target, doneToday, state, remaining } = current
  const said =
    state === 'finished'
      ? `Terminaste ${goal.title}`
      : state === 'past-due'
        ? goal.dueOn === today
          ? `Hoy es ${goal.title}`
          : `Ya fue la fecha de ${goal.title}`
        : left > 0
          ? null
          : allDone
            ? 'Listo por hoy'
            : `${goal.title}: listo`
  // It takes the focus when the step before it leaves: see `step`.
  if (said)
    return (
      <h1 id="hoy-number" tabIndex={-1} className="display hoy-word">
        {said}
      </h1>
    )
  return (
    <h1 id="hoy-number" tabIndex={-1} className="hoy-number">
      <span className="hoy-count display">
        <span className="hoy-figure">{left}</span>{' '}
        {remaining === 1 ? 'última cosa' : unitFor(left, goal.unit)}
      </span>{' '}
      <span className="hoy-of">
        de {goal.title}
        {doneToday > 0
          ? `, ya hiciste ${doneToday} de ${target}`
          : night
            ? ', esta noche'
            : ', hoy'}
      </span>
    </h1>
  )
}

/** One breath: how long it takes, unless the ball already says so, and what is to spare. */
function howLine({
  current,
  today,
  estimate,
  oneGo,
  one,
  many,
}: {
  current: GoalToday
  today: string
  estimate: { minutes: number } | null
  oneGo: boolean
  one: string
  many: string
}): string | null {
  const { state, cushion, left, goal, remaining } = current
  if (state === 'finished') return `${goal.total} de ${goal.total}`
  if (state === 'past-due')
    return goal.dueOn === today
      ? `${plural(remaining, 'Queda', 'Quedan')} ${remaining}`
      : `${plural(remaining, 'Quedó', 'Quedaron')} ${remaining}`
  if (left === 0) {
    const next = amountAfter(goal, current.done)
    return `La próxima, ${next} ${unitFor(next, goal.unit)}`
  }
  const time = estimate ? durationLabel(estimate.minutes) : `Hasta el ${shortDate(goal.dueOn)}`
  const spare =
    cushion < 0
      ? null
      : cushion === 0
        ? 'sin margen'
        : `${plural(cushion, 'te sobra', 'te sobran')} ${cushion} ${plural(cushion, one, many)}`
  const line = [oneGo ? null : time, spare].filter(Boolean).join(', ')
  return line ? line[0]!.toUpperCase() + line.slice(1) : null
}

function Orb({
  block: b,
  now,
  edge,
  left,
  target,
  doneToday,
  onStart,
  onToggle,
}: {
  block: Block | null
  now: number
  edge: number
  left: number
  target: number
  doneToday: number
  onStart: () => void
  onToggle: () => void
}) {
  if (b?.phase === 'break') {
    return (
      <FocusOrb
        state="break"
        progress={1 - (b.until - now) / b.totalMs}
        value={clock(b.until - now)}
        label="Seguir ya"
        onClick={onStart}
      />
    )
  }
  if (b?.phase === 'running' || b?.phase === 'paused') {
    const done = studiedMs(b, now)
    return (
      <FocusOrb
        state={b.phase}
        progress={done / b.plannedMs}
        value={clock(b.plannedMs - done)}
        label={b.phase === 'running' ? 'Pausar' : 'Seguir'}
        onClick={onToggle}
      />
    )
  }
  const finished = left === 0 && doneToday > 0
  const state: FocusOrbState = finished ? 'done' : 'idle'
  return (
    <FocusOrb
      state={state}
      progress={target > 0 ? doneToday / target : 0}
      value={finished ? 'Listo' : `${edge} min`}
      label={finished ? 'Uno más, si querés' : doneToday > 0 ? 'Otro bloque' : 'Empezar'}
      onClick={onStart}
    />
  )
}

function Examples({ today, onPick }: { today: string; onPick: (text: string) => void }) {
  const date = exampleDate(today)
  return (
    <ul className="examples" aria-label="Ejemplos">
      {[
        `500 ejercicios de Análisis para el ${date}`,
        `120 páginas de Sintaxis para el ${date}`,
      ].map((text) => (
        <li key={text}>
          <button type="button" onClick={() => onPick(text)}>
            {text}
          </button>
        </li>
      ))}
    </ul>
  )
}

function PlanRow({
  plan,
  selected,
  onPick,
  onEdit,
  onArchive,
}: {
  plan: GoalToday
  selected: boolean
  onPick: () => void
  onEdit: () => void
  onArchive: () => void
}) {
  const { goal, done, quota, state } = plan
  return (
    <li className="plan-row" data-selected={selected || undefined}>
      <button type="button" className="plan-row-main" aria-pressed={selected} onClick={onPick}>
        <span className="plan-row-quota display">{formatQuota(quota)}</span>
        <span className="min-w-0">
          <strong>{goal.title}</strong>
          <small>
            {done} de {goal.total}, {shortDate(goal.dueOn)}
            {state === 'does-not-fit' ? ', no entra' : ''}
          </small>
        </span>
        <span
          className="plan-row-bar"
          aria-hidden="true"
          style={
            { '--done': `${Math.min(100, (done / goal.total) * 100)}%` } as React.CSSProperties
          }
        />
      </button>
      <span className="plan-row-actions reveal">
        <button
          type="button"
          className="quiet-link"
          aria-label={`Editar el plan de ${goal.title}`}
          onClick={onEdit}
        >
          Editar
        </button>
        <button
          type="button"
          className="quiet-link"
          aria-label={`Sacar el plan de ${goal.title}`}
          onClick={onArchive}
        >
          Sacar
        </button>
      </span>
    </li>
  )
}

function ReplanCard({
  current,
  one,
  onPick,
  onArchive,
}: {
  current: GoalToday
  one: string
  onPick: (option: Replan) => void
  onArchive: () => void
}) {
  const label = (option: Replan) => {
    switch (option.kind) {
      case 'raise':
        return `Subir a ${formatQuota(option.quota)} por ${one}`
      case 'extend':
        return `Correr la fecha al ${shortDate(option.change.dueOn!)}`
      case 'trim':
        return `Llegar a ${option.change.total} de ${current.goal.total}`
    }
  }
  return (
    <section className="replan" aria-labelledby="replan-title">
      <h2 id="replan-title" className="display">
        A {formatQuota(current.quota)} por {one} ya no entra
      </h2>
      <div className="replan-options">
        {replanOptions(current).map((option) => (
          <Button key={option.kind} variant="outline" onClick={() => onPick(option)}>
            {label(option)}
          </Button>
        ))}
        <Button variant="ghost" onClick={onArchive}>
          Sacarlo
        </Button>
      </div>
    </section>
  )
}

function Nights({ nights }: { nights: ReturnType<typeof recentNights> }) {
  const most = Math.max(60, ...nights.map((n) => n.minutes))
  return (
    <ol className="nights-strip" aria-label="Minutos de los últimos 14 días">
      {nights.map((n) => (
        <li
          key={n.day}
          data-studied={n.studied || undefined}
          title={`${shortDate(n.day)}: ${n.studied ? durationLabel(n.minutes) : 'nada'}`}
        >
          <span
            className="nights-bar"
            aria-hidden="true"
            style={{ '--level': `${(n.minutes / most) * 100}%` } as React.CSSProperties}
          />
          <span className="sr-only">
            {shortDate(n.day)}:{' '}
            {n.studied ? countLabel(n.minutes, 'minuto', 'minutos') : 'nada'}
          </span>
        </li>
      ))}
    </ol>
  )
}
