import { useEffect, useRef, useState } from 'react'

import { ErrorState, LoadingRows } from '@/components/empty-state'
import { FocusOrb, type FocusOrbState } from '@/components/art/focus-orb'
import { GlassFill } from '@/components/glass/glass'
import { QuickCapture, type QuickCaptureValues } from '@/components/quick-capture'
import { Button } from '@/components/ui/button'
import { dayMessage, durationLabel, greetingAt } from '@/domain/day-message'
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
import type { AcademicItem } from '@/domain/types'
import { useToast } from '@/components/toast'
import { useAcademicPlan } from '@/features/academic/queries'
import { AgendaLists } from '@/features/items/agenda-lists'
import { useAcademicItems, useCreateAcademicItem } from '@/features/items/queries'
import { buildToday } from '@/features/items/today-model'
import { useSharedCapture } from '@/features/items/use-shared-capture'
import { useRadar } from '@/features/radar/use-radar'
import { morph } from '@/lib/motion/morph'
import { useTheme } from '@/lib/theme/theme-context'
import { plural } from '@/lib/text/plural'

import { agentContext } from './agent-context'
import { AskBox } from './ask-box'
import { BlockReview } from './block-review'
import { FirstRun } from './first-run'
import { PlanCard, type PlanDraft } from './plan-card'
import { clock, studiedMs, useBlock } from './use-block'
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
  const [draft, setDraft] = useState(question)
  const [proposal, setProposal] = useState<PlanDraft | null>(null)
  const [editing, setEditing] = useState<StudyGoal | null>(null)
  const [chosenGoal, setChosenGoal] = useState<string | null>(null)

  const items = itemsQuery.data ?? NO_ITEMS
  const radar = useRadar({
    items,
    subjects: plan.views,
    prerequisitesKnown: plan.prerequisitesKnown,
    dataUpdatedAt: itemsQuery.dataUpdatedAt,
  })
  // A link someone shared (`/add`) opens the capture form here, prefilled.
  const shared = useSharedCapture({
    subjects: plan.views,
    ready: !plan.isLoading && (plan.hasContext || study.available),
  })

  const { goals, sessions, preferences } = study.data
  const now = radar.now
  const today = studyDayOf(now)
  const night = preferences.part === 'night'
  const [one, many] = night ? ['noche', 'noches'] : ['día', 'días']

  const list = orderGoals(
    goals
      .filter((g) => !g.archived)
      .map((g) => goalToday(g, sessions, today))
      .filter((g) => g.state !== 'finished' || g.doneToday > 0),
  )
  const activeId = block.block?.goalId ?? chosenGoal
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

  const phase = block.block?.phase ?? null

  // Each step replaces the last one in place: start it from its top.
  const step = `${phase}-${proposal || editing ? 'card' : ''}`
  const lastStep = useRef(step)
  useEffect(() => {
    if (lastStep.current === step) return
    lastStep.current = step
    window.scrollTo({ top: 0 })
  }, [step])
  const focusing = phase === 'running' || phase === 'paused'
  const night14 = recentNights(sessions, today)
  const studied = night14.filter((n) => n.studied).length
  const method = methodFor(
    current?.goal ?? null,
    new Set(sessions.filter((s) => s.day < today).map((s) => s.day)).size,
  )

  const agenda = buildToday(items, now)
  const pressing = [
    ...agenda.overdue.map((e) => ({ title: e.item.title, daysLeft: -1 })),
    ...agenda.today.map((e) => ({ title: e.item.title, daysLeft: 0 })),
    ...agenda.upcoming.map((e) => ({ title: e.item.title, daysLeft: e.daysLeft })),
  ].filter((e) => e.daysLeft <= 3)
  const message = dayMessage({
    now,
    slots: preferences.week,
    travel: preferences.travel,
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
    if (!study.available || !looksLikeGoal(text, today)) return false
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
    setDraft('')
    return true
  }

  function saveBlock(amount: number, feeling: BlockFeeling) {
    const b = block.block
    if (!b || b.phase !== 'asking') return
    const minutes = Math.max(1, Math.round(b.doneMs / 60_000))
    const session = {
      id: crypto.randomUUID(),
      goalId: b.goalId,
      day: studyDayOf(new Date(b.startedAt)),
      startedAt: b.startedAt,
      minutes,
      amount,
      feeling,
    }
    void study.change(addSession(session))
    toast.show({
      message: `Anotado: ${amount} en ${minutes} min.`,
      action: {
        label: 'Deshacer',
        onAction: () => void study.change(removeSession(session.id)),
      },
    })
    const goal = list.find((g) => g.goal.id === b.goalId)
    const blocksToday = sessions.filter((s) => s.day === session.day).length + 1
    if (goal && goal.left - amount > 0) block.rest(b.goalId, breakAfter(minutes, blocksToday))
    else block.clear()
  }

  function replan(goal: StudyGoal, option: Replan) {
    void study.change(changeGoal(goal.id, option.change))
  }

  async function handleCapture(values: QuickCaptureValues) {
    try {
      await createItem.mutateAsync(values)
      setCaptureOpen(false)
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
        if (!open) shared.dismiss()
      }}
      initialValues={shared.initialValues}
      subjects={plan.views}
      items={items}
      onSubmit={handleCapture}
      isPending={createItem.isPending}
      error={createItem.error instanceof Error ? createItem.error.message : null}
    />
  )

  if (study.isLoading) return <LoadingRows rows={5} />
  if (study.error) return <ErrorState error={study.error} />

  if (study.available && !preferences.ready) {
    return (
      <>
        <FirstRun
          preferences={preferences}
          onDone={(change) => {
            void study.change(setPreferences(change))
            // Nobody wants a white screen at midnight. Only if they never chose.
            if (change.part === 'night' && theme.preference === 'system')
              theme.setPreference('dark')
          }}
        />
        {capture}
      </>
    )
  }

  const simple = study.available && preferences.simple
  const quiet = simple || focusing || phase === 'asking'

  return (
    <div className="hoy" data-focus={focusing || undefined} data-simple={simple || undefined}>
      <header className="hoy-top">
        <div>
          <p className="hoy-greeting display">
            {greetingAt(now)} <small>{dayFormat.format(now).replace(',', '')}</small>
          </p>
          {message.text && phase === null && !focusing ? (
            <p className="hoy-message" data-rest={message.rest || undefined}>
              {message.text}
            </p>
          ) : null}
        </div>
        {study.available && !focusing ? (
          <button
            type="button"
            className="quiet-link"
            aria-pressed={preferences.simple}
            onClick={() => void study.change(setPreferences({ simple: !preferences.simple }))}
          >
            {preferences.simple ? 'Ver todo' : 'Modo simple'}
          </button>
        ) : null}
      </header>

      {phase === 'asking' && current && block.block?.phase === 'asking' ? (
        <BlockReview
          key={block.block.startedAt}
          minutes={Math.max(1, Math.round(block.block.doneMs / 60_000))}
          unit={current.goal.unit}
          suggested={Math.min(
            current.left || current.remaining,
            perBlock ?? Math.max(1, Math.round((current.left || current.quota) / 2)),
          )}
          max={current.remaining}
          onSave={saveBlock}
          onDiscard={block.clear}
        />
      ) : current && !proposal && !editing ? (
        <section
          className={focusing ? 'hoy-hero' : 'hoy-hero glass'}
          aria-labelledby="hoy-number"
        >
          {focusing ? null : <GlassFill clear />}
          <div className="hoy-say">
            <HeroNumber
              current={current}
              night={night}
              allDone={list.every((g) => g.left === 0)}
            />
            {focusing ? (
              <p className="hoy-method-now">{method.now}</p>
            ) : (
              <p className="hoy-how">
                {phase === 'break'
                  ? 'Parate un rato.'
                  : howLine({ current, estimate, oneGo, one, many })}
              </p>
            )}
          </div>
          <div className="hoy-orb">
            <Orb
              block={block}
              edge={blockMinutes}
              left={current.left}
              target={current.target}
              doneToday={current.doneToday}
              onStart={() => morph(ORB, () => block.start(current.goal.id, blockMinutes))}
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
          <h1 className="display">{study.available ? '¿Qué tenés que estudiar?' : 'Hoy'}</h1>
          {study.available ? (
            <>
              <Examples today={today} onPick={(text) => submit(text)} />
            </>
          ) : (
            <p>Los planes de estudio están en la app, con tu carpeta.</p>
          )}
        </section>
      ) : null}

      {current &&
      !quiet &&
      !proposal &&
      !editing &&
      (current.state === 'does-not-fit' || current.state === 'past-due') ? (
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
          compact={simple}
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
          {current && study.available ? (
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

          {current && study.available ? (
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

function HeroNumber({
  current,
  night,
  allDone,
}: {
  current: GoalToday
  night: boolean
  allDone: boolean
}) {
  const { goal, left, target, doneToday, state, remaining } = current
  if (state === 'finished')
    return (
      <h1 id="hoy-number" className="display hoy-word">
        Terminaste {goal.title}
      </h1>
    )
  if (state === 'past-due')
    return (
      <h1 id="hoy-number" className="display hoy-word">
        Ya fue la fecha de {goal.title}
      </h1>
    )
  if (left === 0)
    return (
      <h1 id="hoy-number" className="display hoy-word">
        {allDone ? 'Listo por hoy' : `${goal.title}: listo`}
      </h1>
    )
  return (
    <h1 id="hoy-number" className="hoy-number">
      <span className="hoy-count display">
        <span className="hoy-figure">{left}</span> {remaining === 1 ? 'última cosa' : goal.unit}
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
  estimate,
  oneGo,
  one,
  many,
}: {
  current: GoalToday
  estimate: { minutes: number } | null
  oneGo: boolean
  one: string
  many: string
}): string | null {
  const { state, cushion, left, quota, goal, remaining } = current
  if (state === 'finished') return `${goal.total} de ${goal.total}`
  if (state === 'past-due') return `Quedaron ${remaining}`
  if (left === 0) return `La próxima, ${formatQuota(quota)}`
  const time = estimate ? durationLabel(estimate.minutes) : `Hasta el ${shortDate(goal.dueOn)}`
  const spare =
    cushion < 0
      ? null
      : cushion === 0
        ? 'sin margen'
        : `te sobran ${cushion} ${plural(cushion, one, many)}`
  const line = [oneGo ? null : time, spare].filter(Boolean).join(', ')
  return line ? line[0]!.toUpperCase() + line.slice(1) : null
}

function Orb({
  block,
  edge,
  left,
  target,
  doneToday,
  onStart,
}: {
  block: ReturnType<typeof useBlock>
  edge: number
  left: number
  target: number
  doneToday: number
  onStart: () => void
}) {
  const b = block.block
  if (b?.phase === 'break') {
    return (
      <FocusOrb
        state="break"
        progress={1 - (b.until - block.now) / b.totalMs}
        value={clock(b.until - block.now)}
        label="Seguir ya"
        onClick={onStart}
      />
    )
  }
  if (b?.phase === 'running' || b?.phase === 'paused') {
    const done = studiedMs(b, block.now)
    return (
      <FocusOrb
        state={b.phase}
        progress={done / b.plannedMs}
        value={clock(b.plannedMs - done)}
        label={b.phase === 'running' ? 'Pausar' : 'Seguir'}
        onClick={block.toggle}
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
            {shortDate(n.day)}: {n.studied ? `${n.minutes} minutos` : 'nada'}
          </span>
        </li>
      ))}
    </ol>
  )
}
