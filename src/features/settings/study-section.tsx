import { ErrorState, LoadingRows } from '@/components/empty-state'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { durationLabel } from '@/domain/day-message'
import { setPreferences, type StudyPreferences } from '@/domain/study-data'
import { freeOn, minutesIn, USUAL_HOURS, type Stretch } from '@/domain/study-hours'
import { DaySky } from '@/features/study/day-sky'
import { useStudy } from '@/features/study/use-study'

import { SettingsGroup, SettingsRow, SettingsSwitch } from './settings-ui'
import { SayWeek, WeekLanes } from './week-lanes'

const TRAVEL = [0, 15, 30, 45, 60, 90].map((minutes) => ({
  value: String(minutes),
  label: minutes === 0 ? 'No' : `${minutes}’`,
}))

/**
 * Ajustes → Estudio: the hours of study on one sky, and under it the week they have to
 * fit in, with what is really left of them each day.
 */
export function StudySection() {
  const study = useStudy()
  const { preferences } = study.data
  const save = (change: Partial<StudyPreferences>) => void study.change(setPreferences(change))

  if (study.isLoading) return <LoadingRows rows={5} />
  if (study.error) return <ErrorState error={study.error} />
  const hours = preferences.hours ?? USUAL_HOURS[preferences.part]
  const saveWeek = (week: StudyPreferences['week']) => save({ week })
  const { week, travel } = preferences
  const note = (stretch: Stretch) => {
    const free = ([1, 2, 3, 4, 5] as const).flatMap((day) => freeOn(day, stretch, week, travel))
    return free.length > 0
      ? `${durationLabel(minutesIn(free))} de lunes a viernes`
      : 'Ocupado de lunes a viernes'
  }
  return (
    <>
      <DaySky
        hours={hours}
        note={note}
        onChange={(next, part) => save({ hours: next, part })}
        foot={<SayWeek week={week} onChange={saveWeek} />}
      >
        {(stretch) => (
          <WeekLanes week={week} stretch={stretch} travel={travel} onChange={saveWeek} />
        )}
      </DaySky>
      <SettingsGroup>
        <SettingsRow label="Viaje">
          <SegmentedControl
            label="Minutos de viaje"
            options={TRAVEL}
            value={String(travel)}
            onChange={(travel) => save({ travel: Number(travel) })}
          />
        </SettingsRow>
        <SettingsSwitch
          label="Modo simple"
          checked={preferences.simple}
          onChange={(simple) => save({ simple })}
        />
      </SettingsGroup>
    </>
  )
}
