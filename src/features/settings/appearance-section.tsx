import { Check, Monitor, Moon, Sun } from 'lucide-react'
import type { ReactNode } from 'react'

import { SegmentedControl } from '@/components/ui/segmented-control'
import {
  ACCENTS,
  DEFAULT_ACCENT_HUE,
  type AccentId,
  type ThemePreference,
} from '@/lib/theme/theme'
import { useTheme } from '@/lib/theme/theme-context'
import { cn } from '@/lib/utils'
import { setWeatherOn, useWeather } from '@/lib/weather/weather'

import { SettingsGroup, SettingsRow, SettingsSwitch } from './settings-ui'

const MODES = [
  { value: 'light', label: 'Claro', icon: <Sun /> },
  { value: 'dark', label: 'Oscuro', icon: <Moon /> },
  { value: 'system', label: 'Sistema', icon: <Monitor /> },
] as const satisfies readonly { value: ThemePreference; label: string; icon: ReactNode }[]

/** Literal classes so Tailwind sees them; values live in tokens.css. */
const SWATCH: Record<AccentId, string> = {
  azul: 'bg-(--swatch-azul)',
  verde: 'bg-(--swatch-verde)',
  coral: 'bg-(--swatch-coral)',
  violeta: 'bg-(--swatch-violeta)',
}

/**
 * Ajustes → Apariencia: mode, accent and sky, all kept on this device. The
 * swatches show each accent as it looks in the current theme.
 */
export function AppearanceSection() {
  const { preference, setPreference, accentHue, setAccentHue } = useTheme()
  const weather = useWeather()
  const activeHue = accentHue ?? DEFAULT_ACCENT_HUE

  return (
    <>
      <SettingsGroup>
        <SettingsRow label="Modo">
          <SegmentedControl
            label="Tema de la aplicación"
            options={MODES}
            value={preference}
            onChange={setPreference}
          />
        </SettingsRow>
        <SettingsRow label="Color">
          <div role="group" aria-label="Color de acento" className="swatches">
            {ACCENTS.map((accent) => (
              <button
                key={accent.id}
                type="button"
                aria-label={accent.label}
                title={accent.label}
                aria-pressed={accent.hue === activeHue}
                onClick={() => setAccentHue(accent.hue)}
              >
                <span className={cn('swatch', SWATCH[accent.id])}>
                  <Check aria-hidden="true" />
                </span>
              </button>
            ))}
          </div>
        </SettingsRow>
        <SettingsSwitch label="Clima de Rosario" checked={weather.on} onChange={setWeatherOn} />
      </SettingsGroup>
      {weather.on ? (
        // Their licence asks for the credit, where the data shows.
        <a
          className="settings-credit"
          href="https://open-meteo.com/"
          target="_blank"
          rel="noreferrer"
        >
          Open-Meteo
        </a>
      ) : null}
    </>
  )
}
