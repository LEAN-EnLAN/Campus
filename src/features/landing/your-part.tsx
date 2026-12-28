import { useEffect, useRef, useState, type CSSProperties } from 'react'

import { Button } from '@/components/ui/button'
import { exampleDate } from '@/domain/study-intake'
import { quotaOf, studyDayOf, type GoalToday } from '@/domain/study-plan'
import { unitFor } from '@/domain/study-text'
import { bringPlan } from '@/lib/demo/brought-plan'

import { Group, MEMBERS } from './group'
import { landingLinks } from './landing-links'
import { planFor, readWork, usualDaysOff } from './read-plan'
import { prefersStill } from './still'

const LEFT = [
  'Laburás vos.',
  'Laburan dos.',
  'Laburan tres.',
  'Laburan cuatro.',
  'Laburan cinco.',
] as const

const EVERYONE = MEMBERS.map((_, member) => member)
/** They leave on their own, one after the other, once the piles have landed. */
const FIRST_OUT = [
  { member: 3, after: 1500 },
  { member: 4, after: 1950 },
] as const

/**
 * The first screen: what a group leaves you. The sentence, the people and the days are
 * resolved by the app's own rule, and the button takes that plan to the demo.
 */
export function YourPart() {
  const [today] = useState(() => studyDayOf(new Date()))
  const example = `80 páginas del proyecto final, ${exampleDate(today)}`
  const [text, setText] = useState(example)
  const read = readWork(text, today)
  /** The last sentence that could be read: what is on screen while another is written. */
  const [last, setLast] = useState(() => read!)
  if (
    read &&
    (read.total !== last.total || read.dueOn !== last.dueOn || read.unit !== last.unit)
  )
    setLast(read)
  const work = read ?? last

  const [working, setWorking] = useState<readonly number[]>(() =>
    prefersStill() ? [0, 1, 2] : EVERYONE,
  )
  const touched = useRef(false)
  useEffect(() => {
    if (prefersStill()) return
    const timers = FIRST_OUT.map(({ member, after }) =>
      window.setTimeout(() => {
        if (!touched.current) setWorking((now) => now.filter((m) => m !== member))
      }, after),
    )
    return () => timers.forEach(clearTimeout)
  }, [])

  /** Chosen on the slider, for as long as the date allows it. */
  const [chosen, setChosen] = useState<number | null>(null)
  const most = work.available - 1
  const daysOff = Math.min(most, chosen ?? usualDaysOff(work.available))
  const people = working.length
  const plan = planFor(work, today, { daysOff, people })

  return (
    <section aria-labelledby="lp-title" className="lp-hero">
      <h1 id="lp-title" className="display">
        Son cinco. <br />
        <span key={people}>{LEFT[people - 1]}</span>
      </h1>
      <Group
        total={work.total}
        today={plan.target}
        working={working}
        onChange={(next) => {
          touched.current = true
          setWorking(next)
        }}
      />
      <div className="lp-deal">
        <p className="display lp-yours" aria-live="polite">
          {read ? yours(plan) : '¿Cuánto es? ¿Para cuándo?'}
        </p>
        <form
          action={landingLinks.demo}
          onSubmit={(event) => {
            if (!read) return event.preventDefault()
            bringPlan(plan.goal)
          }}
        >
          <div className="lp-composer">
            <input
              data-bare
              type="text"
              aria-label="¿Qué entregan y para cuándo?"
              value={text}
              placeholder={example}
              autoComplete="off"
              enterKeyHint="go"
              onChange={(event) => setText(event.target.value)}
            />
            <Button type="submit" variant="primary" size="lg" disabled={!read}>
              Ver qué me toca
            </Button>
          </div>
          <label className="lp-off">
            Días para boludear
            <input
              type="range"
              min={0}
              max={Math.max(1, most)}
              value={daysOff}
              disabled={most < 1}
              style={{ '--fill': most < 1 ? 0 : daysOff / most } as CSSProperties}
              onChange={(event) => setChosen(Number(event.target.value))}
            />
            <output>{daysOff}</output>
          </label>
        </form>
      </div>
    </section>
  )
}

/** "Te tocan 27 páginas. 2 por día." */
function yours({ goal, target }: GoalToday): string {
  const quota = quotaOf(goal)
  const every = quota < 1 ? Math.round(1 / quota) : 1
  const pace = every > 1 ? `1 cada ${every}\u00a0días` : `${target} por\u00a0día`
  const all = `${goal.total}\u00a0${unitFor(goal.total, goal.unit)}`
  return goal.total === 1 ? `Te toca ${all}.` : `Te tocan ${all}. ${pace}.`
}
