import { useEffect, useState } from 'react'

import { previewPart } from '@/components/glass/engine'
import { Button } from '@/components/ui/button'
import type { StudyPart, StudyPreferences } from '@/domain/study-data'

import { PARTS } from './week'

export function PartPicker({
  value,
  onChange,
}: {
  value: StudyPart
  onChange: (part: StudyPart) => void
}) {
  return (
    <div className="part-picker" role="group" aria-label="Cuándo estudiás">
      {PARTS.map((part) => (
        <button
          key={part.value}
          type="button"
          aria-pressed={value === part.value}
          onClick={() => onChange(part.value)}
        >
          <span className="part-sky" data-part={part.value} aria-hidden="true" />
          <span className="display">{part.label}</span>
        </button>
      ))}
    </div>
  )
}

/** Two taps before the first plan. Everything here lives in Ajustes afterwards. */
export function FirstRun({
  preferences,
  onDone,
}: {
  preferences: StudyPreferences
  onDone: (change: Partial<StudyPreferences>) => void
}) {
  const [part, setPart] = useState(preferences.part)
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
        <p>Un número por día, el mismo hasta el final. ¿Cuándo estudiás?</p>
      </header>
      <PartPicker value={part} onChange={setPart} />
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
        onClick={() => onDone({ part, simple, ready: true })}
      >
        Empezar
      </Button>
    </div>
  )
}
