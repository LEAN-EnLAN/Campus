import { useEffect, useState } from 'react'

import { previewPart } from '@/components/glass/engine'
import { Button } from '@/components/ui/button'
import type { StudyPreferences } from '@/domain/study-data'
import { USUAL_HOURS } from '@/domain/study-hours'

import { DaySky } from './day-sky'

/** Two taps before the first plan. Everything here lives in Ajustes afterwards. */
export function FirstRun({
  preferences,
  onDone,
}: {
  preferences: StudyPreferences
  onDone: (change: Partial<StudyPreferences>) => void
}) {
  const [{ hours, part }, setWhen] = useState({
    hours: preferences.hours ?? USUAL_HOURS[preferences.part],
    part: preferences.part,
  })
  const [simple, setSimple] = useState(preferences.simple)

  // Picking a part of the day changes the light behind the window.
  useEffect(() => {
    previewPart(part)
    return () => previewPart(null)
  }, [part])

  return (
    <div className="first-run">
      <header>
        <h1 className="display">Vos estudiás. Campus organiza.</h1>
        <p>¿Cuándo estudiás?</p>
      </header>
      <DaySky hours={hours} onChange={(next, at) => setWhen({ hours: next, part: at })} />
      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={simple}
          onChange={(event) => setSimple(event.target.checked)}
        />
        <strong>Modo simple</strong>
      </label>
      <Button
        variant="primary"
        size="lg"
        className="justify-self-start"
        onClick={() => onDone({ hours, part, simple, ready: true })}
      >
        Empezar
      </Button>
    </div>
  )
}
