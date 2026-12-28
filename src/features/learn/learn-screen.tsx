import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'

import { ArtIcon } from '@/components/art/icon'
import { GlassFill } from '@/components/glass/glass'
import { Button } from '@/components/ui/button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { bySubject, isDue, lastLesson, type LessonRecord } from '@/domain/lesson'
import { matchSubject } from '@/domain/study-intake'
import { studyDayOf } from '@/domain/study-plan'
import { useAcademicPlan } from '@/features/academic/queries'
import { Composer } from '@/features/study/composer'
import { DictateButton } from '@/features/study/dictate-button'
import { Told } from '@/features/study/told'
import { useStudy } from '@/features/study/use-study'
import { vaultKeys } from '@/features/vault/queries'
import { useFiles, useFilesPlace } from '@/lib/files/context'
import { ensureSessionIndex, sessionFor } from '@/lib/knowledge/session-index'
import { useWorkspace } from '@/lib/runtime/workspace'

import { leaveAnswers, startAnswers, useAnswers } from './answer'
import { AnswerView } from './answer-view'
import { lookOutside } from './research'
import { findNotes } from './find-notes'
import { IdeaMap } from './idea-map'
import { forgetLesson, keepLesson, useKeptLesson, type KeptLesson } from './kept-lesson'
import { goOnWith, putAway, startLesson, useLesson } from './lesson'
import { LessonView } from './lesson-view'
import { SAMPLE_TOPIC } from './sample'
import { SourceChips } from './source-chips'
import { leaveTalk, openTalk, startTalk, stopOpening, useTalk } from './talk'
import { TalkView } from './talk-view'
import { useDraft } from './use-draft'
import { useSources } from './use-sources'
import { useTeacher } from './use-teacher'
import { useRecordings, useVoice } from './use-voice'
import { useWayBack } from './use-way-back'
import { VoiceRow } from './voice-row'
import { comesBack } from './when'

interface Wanted {
  topic: string
  subjectId: string | null
  /** The one idea of the topic they came for. */
  focus?: string
  /** One that was going on already. */
  kept?: KeptLesson
}

const MODES = {
  clase: {
    label: 'Clase',
    title: '¿Qué querés entender?',
    box: 'Qué querés entender',
    hint: 'Límites, la Ley de Ohm, Kant…',
    yes: 'Dale, empezar',
  },
  respuesta: {
    label: 'Respuesta',
    title: '¿Qué querés saber?',
    box: 'Qué querés saber',
    hint: 'Algo de tus apuntes, PDF o fotos',
    yes: 'Dale, preguntar',
  },
  investigar: {
    label: 'Investigar',
    title: '¿Qué querés investigar?',
    box: 'Qué querés investigar',
    hint: '¿Sirve repasar espaciado para un final?',
    yes: 'Dale, investigar',
  },
  audio: {
    label: 'Audio',
    title: '¿Qué querés escuchar?',
    box: 'Qué querés escuchar',
    hint: 'La Revolución de Mayo',
    yes: 'Dale, grabar',
  },
  video: {
    label: 'Video',
    title: '¿Qué querés ver?',
    box: 'Qué querés ver',
    hint: 'Cómo funciona una pila',
    yes: 'Dale, filmar',
  },
} as const
export type LearnMode = keyof typeof MODES
export const isLearnMode = (value: unknown): value is LearnMode =>
  typeof value === 'string' && Object.hasOwn(MODES, value)

const wantedOf = ({ topic, subjectId }: LessonRecord): Wanted => ({ topic, subjectId })

/** The ones Ana and Leo tell. */
const isTold = (mode: LearnMode): mode is 'audio' | 'video' =>
  mode === 'audio' || mode === 'video'

interface Props {
  subjectId?: string
  mode?: LearnMode
  onMode?: (mode: LearnMode) => void
}

/** Aprender: say what you want, and choose how: a lesson, an answer with its sources, two people talking, a film. */
export function LearnScreen(props: Props) {
  const where = useFilesPlace()
  // What was going on in another folder is not of this one.
  const ofHere = <T extends { where?: string | null }>(one: T | null) =>
    one && (one.where ?? where) === where ? one : null
  const lesson = ofHere(useLesson())
  const answers = ofHere(useAnswers())
  const talk = useTalk()
  const front = Math.max(lesson?.front ?? 0, answers?.front ?? 0, talk?.front ?? 0)
  // What takes the place of something starts at its top, and the keyboard with it.
  const shown = [lesson, answers, talk].find((one) => one?.front === front)?.id
  const before = useRef(shown)
  useEffect(() => {
    if (before.current === shown) return
    before.current = shown
    window.scrollTo({ top: 0 })
    if (document.activeElement === document.body)
      document.querySelector<HTMLElement>('.learn > h1, .lesson-top > h1')?.focus()
  }, [shown])
  if (lesson?.front === front) return <LessonView key={lesson.id} lesson={lesson} />
  if (answers?.front === front) return <AnswerView key={answers.id} answers={answers} />
  if (talk?.front === front) return <TalkView key={talk.id} talk={talk} />
  return <Start {...props} where={where} />
}

function Start({
  subjectId,
  mode: wantedMode = 'clase',
  onMode,
  where,
}: Props & { where: string | null }) {
  const plan = useAcademicPlan()
  const study = useStudy()
  const files = useFiles()
  const client = useQueryClient()
  const { vaultId } = useWorkspace()
  const { who, isLoading, told, toldKey, ear, draws } = useTeacher()
  const voice = useVoice(files !== null)
  // Without a folder there is nothing of theirs to answer from, nor where to keep a
  // recording; and only the app on a Mac can say one.
  const can = (value: LearnMode) =>
    value === 'respuesta'
      ? files !== null
      : !isTold(value) ||
        (files !== null &&
          (voice.voice?.speaks === true || (voice.isLoading && value === wantedMode)))
  const mode: LearnMode = can(wantedMode) ? wantedMode : 'clase'
  const says = MODES[mode]
  const inFolder = mode === 'respuesta' || isTold(mode)
  const sources = useSources(inFolder)
  const recordings = useRecordings(isTold(mode) ? mode : null)
  const [draft, setDraft] = useDraft('aprender')
  const [withNotes, setWithNotes] = useState(false)
  const [withCodex, setWithCodex] = useState(false)
  const [waiting, setWaiting] = useState<Wanted | null>(null)
  const [early, setEarly] = useState<Wanted | null>(null)
  const [opening, setOpening] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  /** Nobody to do it: that one is solved somewhere else. */
  const [nobody, setNobody] = useState(false)
  const kept = useKeptLesson(where)
  const wayBack = useWayBack()
  const box = useRef<HTMLDivElement>(null)
  const typed = useRef('')

  const now = new Date()
  const today = studyDayOf(now)
  const { lessons, goals } = study.data
  const groups = bySubject(lessons)
  const about = subjectId ? plan.subjectById.get(subjectId) : undefined

  // What they are studying now comes before what they are enrolled in.
  const ideas = new Map<string, Wanted>()
  if (about) ideas.set(about.name, { topic: about.name, subjectId: about.id })
  for (const goal of goals)
    if (!goal.archived) ideas.set(goal.title, { topic: goal.title, subjectId: goal.subjectId })
  for (const view of plan.views)
    if (view.status === 'in_progress')
      ideas.set(view.name, { topic: view.name, subjectId: view.id })

  // Asked from the end of a long list, what it says is up here.
  useEffect(() => {
    if (waiting || problem || nobody) box.current?.scrollIntoView({ block: 'nearest' })
  }, [waiting, problem, nobody])

  useEffect(() => stopOpening, [])

  function quiet() {
    setProblem(null)
    setNobody(false)
  }
  function ask(topic: string) {
    begin({ topic, subjectId: about?.id ?? matchSubject(topic, plan.views)?.id ?? null })
  }
  // A program of theirs is one thing; a company with their key, another.
  const agreedBefore = who?.kind === 'key' ? toldKey === who.settings.provider : told
  function begin(wanted: Wanted, agreed = agreedBefore) {
    if (wanted.kept?.sample && where) return goOnWith(wanted.kept, { kind: 'sample' }, where)
    // Still looking at who there is: it goes on by itself.
    if (!who && isLoading) return setEarly(wanted)
    if (!who) return setNobody(true)
    // To investigate nobody of theirs reads anything: only the question goes out.
    const given = wanted.kept?.opening.includes('<apuntes>')
    const reads = who.kind === 'agent' || inFolder || (wanted.kept ? given : withNotes)
    if (!agreed && mode !== 'investigar' && reads) return setWaiting(wanted)
    setWaiting(null)
    if (draft.trim() === wanted.topic) setDraft('')
    if (mode === 'clase') void open(wanted)
    else if (isTold(mode)) tell(wanted, mode === 'video')
    else answer(wanted)
  }
  useEffect(() => {
    if (!early || isLoading) return
    setEarly(null)
    begin(early)
    // Only when who there is becomes known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [early, isLoading])
  function answer(wanted: Wanted) {
    if (!who) return
    const subject = about?.name ?? null
    putAway()
    leaveTalk()
    if (mode === 'investigar') {
      const web = who.kind === 'agent' && who.agent !== 'local'
      return startAnswers(wanted.topic, {
        subject,
        research: true,
        where,
        who: web ? { ...who, web } : who,
        lookUp: lookOutside,
      })
    }
    if (sources.lookUp)
      startAnswers(wanted.topic, { subject, where, who, lookUp: sources.lookUp })
  }
  function tell(wanted: Wanted, film: boolean) {
    if (!who || !files || !vaultId) return
    putAway()
    leaveAnswers()
    startTalk({
      topic: wanted.topic,
      subject: about?.name ?? null,
      who,
      vault: vaultId,
      files,
      lookUp: sources.lookUp,
      ...(film ? { film: draws && withCodex ? 'codex' : 'commons' } : {}),
      onSaved: (path, note) => {
        void ensureSessionIndex(files).then(
          () => sessionFor(files).index.upsert(path, note),
          () => undefined,
        )
        void client.invalidateQueries({ queryKey: vaultKeys.allDirs })
      },
    })
  }
  async function again(path: string) {
    if (files && vaultId && !(await openTalk(files, vaultId, path)))
      setProblem(`No pudimos abrir ese ${mode}.`)
  }
  async function open(wanted: Wanted) {
    if (!who || opening) return
    const { kept: before, ...about } = wanted
    if (before && where) {
      leaveAnswers()
      leaveTalk()
      return goOnWith(before, { ...who, notes: [], folder: before.folder }, where)
    }
    const subject = wanted.subjectId
      ? (plan.subjectById.get(wanted.subjectId)?.name ?? null)
      : null
    // A folder that cannot be read is a lesson without notes, not a dead button.
    const reads = who.kind === 'agent' && who.agent !== 'local'
    setOpening(true)
    const notes =
      !reads && withNotes && files
        ? await findNotes(files, `${wanted.topic} ${subject ?? ''}`).catch(() => [])
        : []
    leaveAnswers()
    leaveTalk()
    startLesson({
      ...about,
      where,
      subject,
      before: lastLesson(lessons, wanted),
      teacher: { ...who, notes, folder: reads && withNotes },
    })
  }

  return (
    <div className="learn">
      <h1 className="learn-title display" tabIndex={-1}>
        {says.title}
      </h1>
      <SegmentedControl
        label="Cómo"
        className="learn-modes"
        options={Object.entries(MODES)
          .map(([value, { label }]) => ({ value: value as LearnMode, label }))
          .filter(({ value }) => can(value))}
        value={mode}
        onChange={(next) => {
          quiet()
          setWaiting(null)
          setEarly(null)
          onMode?.(next)
        }}
      />

      <div ref={box} className="ask">
        {waiting && who ? (
          <Told
            by={
              who.kind === 'agent' ? { agent: who.agent } : { provider: who.settings.provider }
            }
            yes={says.yes}
            onYes={() => begin(waiting, true)}
            onNo={() => {
              setWaiting(null)
              box.current?.querySelector('textarea')?.focus()
            }}
          />
        ) : null}
        {problem ? (
          <p role="alert" className="ask-hint">
            {problem}
          </p>
        ) : null}
        {nobody && !who ? (
          <p role="status" className="ask-hint">
            {mode === 'clase'
              ? 'Elegí quién enseña y empezamos.'
              : 'Elegí quién responde y empezamos.'}{' '}
            <Link to="/settings" search={{ seccion: 'asistente' }} className="quiet-link">
              Ver agentes
            </Link>
          </p>
        ) : null}
        <Composer
          value={draft}
          onChange={(next) => {
            quiet()
            setDraft(next)
          }}
          onSubmit={ask}
          label={says.box}
          busy={opening || early !== null}
          placeholder={
            !about
              ? says.hint
              : mode === 'clase'
                ? `Un tema de ${about.name}`
                : `Algo de ${about.name}`
          }
          dictation={
            ear ? (
              <DictateButton
                key={ear}
                engine={ear}
                onText={(text) => setDraft([typed.current, text].filter(Boolean).join(' '))}
                onStart={() => {
                  typed.current = draft.trim()
                  quiet()
                }}
                onError={setProblem}
              />
            ) : null
          }
          footer={
            who ? (
              <>
                <span className="composer-agent">{who.name}</span>
                {files && mode === 'clase' ? (
                  <button
                    type="button"
                    className="learn-notes"
                    aria-pressed={withNotes}
                    onClick={() => setWithNotes(!withNotes)}
                  >
                    <ArtIcon name={withNotes ? 'listo' : 'notas'} active={withNotes} />
                    Con mis apuntes
                  </button>
                ) : null}
                {draws && mode === 'video' ? (
                  <button
                    type="button"
                    className="learn-notes"
                    aria-pressed={withCodex}
                    onClick={() => setWithCodex(!withCodex)}
                  >
                    <ArtIcon name={withCodex ? 'listo' : 'aprender'} active={withCodex} />
                    Imágenes con Codex
                  </button>
                ) : null}
              </>
            ) : null
          }
        />
      </div>

      {isTold(mode) ? <VoiceRow with={voice} /> : null}

      {inFolder && sources.state ? (
        <SourceChips state={sources.state} within={sources.within} />
      ) : null}

      {mode === 'clase' && kept && where ? (
        <section className="learn-sample glass" aria-labelledby="learn-kept">
          <GlassFill />
          <h2 id="learn-kept">{kept.topic}</h2>
          <p>Paso {kept.steps.length + (kept.steps.at(-1)?.answer ? 1 : 0)}</p>
          <div className="learn-row">
            <Button
              variant="primary"
              disabled={early !== null}
              onClick={() => begin({ topic: kept.topic, subjectId: kept.subjectId, kept })}
            >
              Seguir la clase
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                forgetLesson(where, kept.id)
                wayBack('Descartaste la clase.', () => keepLesson(where, kept))
              }}
            >
              Descartar
            </Button>
          </div>
        </section>
      ) : null}

      {who && mode === 'clase' && ideas.size > 0 ? (
        <div className="examples" role="group" aria-label="De lo que estás viendo">
          {[...ideas.values()].slice(0, 6).map((idea) => (
            <button key={idea.topic} type="button" onClick={() => begin(idea)}>
              {idea.topic}
            </button>
          ))}
        </div>
      ) : null}

      {!who && !isLoading && mode === 'clase' && !kept ? (
        <section className="learn-sample glass" aria-labelledby="learn-sample">
          <GlassFill />
          <h2 id="learn-sample">{SAMPLE_TOPIC}</h2>
          <p>Clase de muestra</p>
          <div className="learn-row">
            <Button
              variant="primary"
              onClick={() =>
                startLesson({
                  topic: SAMPLE_TOPIC,
                  subjectId: null,
                  subject: null,
                  teacher: { kind: 'sample' },
                  where,
                  before: null,
                })
              }
            >
              Probarla
            </Button>
            <Link
              to="/settings"
              search={{ seccion: 'asistente' }}
              className="quiet-link learn-choose"
            >
              Elegir quién enseña
            </Link>
          </div>
        </section>
      ) : null}

      {isTold(mode) && recordings.length > 0 ? (
        <section aria-labelledby="learn-heard" className="learn-again">
          <h2 id="learn-heard" className="section-name">
            {mode === 'video' ? 'Para ver' : 'Para escuchar'}
          </h2>
          <ul className="pane pane-rows">
            {recordings.map(({ path, name, when }) => (
              <li key={path}>
                <button type="button" className="learn-record" onClick={() => void again(path)}>
                  <span className="learn-record-what">
                    <strong>{name}</strong>
                  </span>
                  <span className="learn-record-when">
                    {when.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {mode === 'clase' && lessons.length > 0 ? (
        <section aria-labelledby="learn-again" className="learn-again">
          <h2 id="learn-again" className="section-name">
            Lo que viste
          </h2>
          {groups.map(({ subjectId: of, topics }) => {
            const name = of ? plan.subjectById.get(of)?.name : null
            return (
              <div key={of ?? ''} className="learn-group">
                {groups.length > 1 ? <h3>{name ?? 'Otros temas'}</h3> : null}
                <ul className="pane pane-rows">
                  {topics.map((record) => (
                    <li key={record.id} className="learn-topic">
                      <button
                        type="button"
                        className="learn-record"
                        data-due={isDue(record, today) || undefined}
                        onClick={() => begin(wantedOf(record))}
                      >
                        <span className="learn-record-what">
                          <strong>{record.topic}</strong>
                          {!record.ideas?.length && record.review.length > 0 ? (
                            <span>{record.review.join(', ')}</span>
                          ) : null}
                        </span>
                        <span className="learn-record-when">{comesBack(record, now)}</span>
                      </button>
                      {record.ideas?.length ? (
                        <IdeaMap
                          topic={record.topic}
                          ideas={record.ideas}
                          onPick={(focus) => begin({ ...wantedOf(record), focus })}
                        />
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </section>
      ) : null}
    </div>
  )
}
