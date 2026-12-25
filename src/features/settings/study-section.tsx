import { SegmentedControl } from '@/components/ui/segmented-control'
import { setPreferences, type StudyPreferences } from '@/domain/study-data'
import { PartPicker } from '@/features/study/first-run'
import { useStudy } from '@/features/study/use-study'

import { SettingsGroup, SettingsRow, SettingsSwitch } from './settings-ui'
import { WeekBoard } from './week-board'

const TRAVEL = [0, 15, 30, 45, 60, 90].map((minutes) => ({
  value: String(minutes),
  label: minutes === 0 ? 'No' : `${minutes}’`,
}))

/** Ajustes → Estudio: the hour, how much is on the screen, and the week. */
export function StudySection() {
  const study = useStudy()
  const { preferences } = study.data
  const save = (change: Partial<StudyPreferences>) => void study.change(setPreferences(change))

  if (!study.available)
    return (
      <SettingsGroup>
        <SettingsRow label="Solo en esta computadora">{null}</SettingsRow>
      </SettingsGroup>
    )
  return (
    <>
      <PartPicker value={preferences.part} onChange={(part) => save({ part })} />
      <SettingsGroup>
        <SettingsSwitch
          label="Modo simple"
          checked={preferences.simple}
          onChange={(simple) => save({ simple })}
        />
      </SettingsGroup>
      <SettingsGroup title="Tu semana">
        <SettingsRow wide>
          <WeekBoard
            week={preferences.week}
            travel={preferences.travel}
            onChange={(week) => save({ week })}
          />
        </SettingsRow>
        <SettingsRow label="Viaje">
          <SegmentedControl
            label="Minutos de viaje"
            options={TRAVEL}
            value={String(preferences.travel)}
            onChange={(travel) => save({ travel: Number(travel) })}
          />
        </SettingsRow>
      </SettingsGroup>
    </>
  )
}
