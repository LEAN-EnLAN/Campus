import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { CampusLogo } from '@/components/brand/campus-logo'
import { ErrorState } from '@/components/empty-state'
import { Backdrop, GlassFill } from '@/components/glass/glass'
import { Button } from '@/components/ui/button'
import { Illustration } from '@/components/ui/illustration'
import { TextField } from '@/components/ui/field'
import {
  useAcademicContext,
  useAcademicUnits,
  useCurricula,
  useInstitutions,
  usePrograms,
  useSaveAcademicContext,
} from '@/features/academic/queries'
import { onboardingExit, parseOnboardingSearch } from '@/features/academic/onboarding-exit'
import { useDocumentTitle } from '@/lib/hooks/use-document-title'
import { useDemo } from '@/lib/runtime/demo'
import { useRequiresAccount } from '@/lib/runtime/identity'
import { useWorkspace } from '@/lib/runtime/workspace'
import { useAuth } from '@/features/auth/auth-context'

export const Route = createFileRoute('/onboarding')({
  // `?from=settings` — set by Ajustes, so only that visit offers "Volver a ajustes".
  validateSearch: parseOnboardingSearch,
  component: OnboardingScreen,
})

const STEPS = ['Universidad', 'Facultad', 'Carrera', 'Plan'] as const
const QUESTIONS = [
  '¿En qué universidad estudiás?',
  '¿En qué facultad o regional?',
  '¿Qué carrera?',
  '¿Con qué plan?',
] as const

/**
 * CAP-ONBOARD-001 / CAP-ONBOARD-002 — 60–120 seconds, four choices, no avatar,
 * no interests, no bio before value.
 *
 * Every step is picked from real seeded data. The escape hatch at the bottom
 * writes an `unmapped` context so a student whose plan we do not have can still
 * use Campus — and the gap is recorded rather than invented around.
 */
function OnboardingScreen() {
  const { session, loading } = useAuth()
  const requiresAccount = useRequiresAccount()
  const workspace = useWorkspace()
  const demo = useDemo()
  useDocumentTitle('Tu carrera · Campus')
  const navigate = useNavigate()
  const { from } = Route.useSearch()

  const [institutionId, setInstitutionId] = useState<string | null>(null)
  const [unitId, setUnitId] = useState<string | null>(null)
  const [programId, setProgramId] = useState<string | null>(null)
  const [curriculumId, setCurriculumId] = useState<string | null>(null)
  const [manual, setManual] = useState(false)
  const [manualLabel, setManualLabel] = useState('')
  const [activeStep, setActiveStep] = useState(0)
  const [confirmed, setConfirmed] = useState(false)
  const stepHeading = useRef<HTMLHeadingElement>(null)
  const previousStep = useRef({ activeStep, manual, confirmed })

  useEffect(() => {
    const previous = previousStep.current
    if (
      previous.activeStep !== activeStep ||
      previous.manual !== manual ||
      previous.confirmed !== confirmed
    ) {
      stepHeading.current?.focus()
    }
    previousStep.current = { activeStep, manual, confirmed }
  }, [activeStep, manual, confirmed])

  const institutions = useInstitutions()
  const units = useAcademicUnits(institutionId)
  const programs = usePrograms(unitId)
  const curricula = useCurricula(programId)
  const existing = useAcademicContext()
  const save = useSaveAcademicContext()

  useEffect(() => {
    // Same rule as the app layout: LOCAL mode has no account, and a student
    // choosing their carrera does not need one.
    if (requiresAccount && !loading && !session) void navigate({ to: '/login' })
  }, [loading, session, navigate, requiresAccount])

  // Coming back: start from what the student already chose, not from a blank
  // form that reads like "start over". Once, and only if they have not touched
  // anything yet — a late answer must never overwrite a click.
  const seeded = useRef(false)
  useEffect(() => {
    const current = existing.data
    if (!current || seeded.current) return
    seeded.current = true
    if (current.unmappedLabel) {
      setManual(true)
      setManualLabel(current.unmappedLabel)
      return
    }
    setInstitutionId(current.institutionId)
    setUnitId(current.academicUnitId)
    setProgramId(current.programId)
    setCurriculumId(current.curriculumId)
    if (current.programId) setActiveStep(3)
  }, [existing.data])

  // Pre-select when there is only one option — a list of one is not a decision.
  useEffect(() => {
    if (units.data?.length === 1 && !unitId) setUnitId(units.data[0]!.id)
  }, [units.data, unitId])
  useEffect(() => {
    if (curricula.data?.length === 1 && !curriculumId) setCurriculumId(curricula.data[0]!.id)
  }, [curricula.data, curriculumId])

  // A step is done when the student has a choice there — the radio on screen is
  // checked — and never otherwise. It used to be derived from "how far along",
  // which put four green checks on the free-text path where nothing was chosen.
  const stepDone = [institutionId, unitId, programId, curriculumId].map((id) => id !== null)

  const coverage = coverageLine((institutions.data ?? []).map((i) => i.shortName))
  const selectedInstitution = institutions.data?.find((item) => item.id === institutionId)?.name
  const selectedUnit = units.data?.find((item) => item.id === unitId)?.name
  const selectedProgram = programs.data?.find((item) => item.id === programId)?.name
  const selectedCurriculum = curricula.data?.find((item) => item.id === curriculumId)
  const selected = [
    selectedInstitution,
    selectedUnit,
    selectedProgram,
    selectedCurriculum?.version,
  ]
  const canVisit = [true, Boolean(institutionId), Boolean(unitId), Boolean(programId)]
  const exit = onboardingExit({ from, hasContext: Boolean(existing.data) || confirmed })
  const workspacePlace = workspace.folder
    ? `Se guarda en esta computadora, en ${workspace.folder.name}.`
    : demo.active
      ? 'En la demo no se guarda nada.'
      : 'Se guarda en tu cuenta de Campus Cloud.'

  async function confirm() {
    try {
      await save.mutateAsync({
        institutionId: manual ? null : institutionId,
        academicUnitId: manual ? null : unitId,
        programId: manual ? null : programId,
        curriculumId: manual ? null : curriculumId,
        unmappedLabel: manual ? manualLabel.trim() || 'Carrera no listada' : null,
      })
      setConfirmed(true)
    } catch {
      // The mutation exposes its error in the form, and keeps all selections.
    }
  }

  // Gate on the session too, not just the auth load: otherwise the whole wizard
  // paints for one tick before the redirect effect fires.
  if (requiresAccount && (loading || !session)) return null

  return (
    <main className="blue-onboarding">
      <Backdrop full />
      <div className="blue-onboarding-container">
        <header className="blue-onboarding-top">
          <CampusLogo wordmark />
          {exit ? (
            exit.to === '/settings' ? (
              // Back to the section they left from, not to Ajustes' index.
              <Link
                to="/settings"
                search={{ seccion: 'carrera' }}
                className="quiet-link inline-flex items-center gap-1.5"
              >
                <ArrowLeft size={16} aria-hidden="true" /> {exit.label}
              </Link>
            ) : (
              <Link to={exit.to} className="quiet-link inline-flex items-center gap-1.5">
                <ArrowLeft size={16} aria-hidden="true" /> {exit.label}
              </Link>
            )
          ) : null}
        </header>

        {confirmed ? (
          <section className="blue-onboarding-complete glass" role="status">
            <GlassFill />
            <Illustration name="onboarding-ready" decorative size="lg" />
            <h1 ref={stepHeading} tabIndex={-1} className="page-title">
              Tu plan ya está en Campus.
            </h1>
            <Button
              variant="primary"
              size="lg"
              onClick={() => void navigate({ to: manual ? '/plan' : '/plan/progress' })}
            >
              {manual ? 'Ir a mi plan' : 'Marcar estado de materias'}
            </Button>
          </section>
        ) : (
          <div className="blue-onboarding-layout">
            <section className="blue-onboarding-primary" aria-labelledby="onboarding-title">
              <header className="blue-onboarding-intro">
                <h1 id="onboarding-title" className="page-title">
                  {manual ? 'Empezá con tu propia carrera.' : 'Organicemos tu recorrido.'}
                </h1>
                {!manual && coverage ? (
                  <p className="blue-onboarding-coverage">{coverage}</p>
                ) : null}
              </header>

              {!manual ? (
                <nav className="blue-onboarding-progress" aria-label="Pasos de configuración">
                  <ol>
                    {STEPS.map((label, index) => (
                      <li key={label}>
                        <button
                          type="button"
                          disabled={!canVisit[index]}
                          aria-current={activeStep === index ? 'step' : undefined}
                          data-active={activeStep === index}
                          data-complete={stepDone[index]}
                          onClick={() => setActiveStep(index)}
                        >
                          <span>{label}</span>
                          <small>
                            {selected[index] ?? `Paso ${index + 1} de ${STEPS.length}`}
                          </small>
                        </button>
                      </li>
                    ))}
                  </ol>
                </nav>
              ) : null}

              <form
                className="blue-onboarding-form-panel glass"
                aria-busy={save.isPending}
                onSubmit={(event) => {
                  event.preventDefault()
                  if (
                    !save.isPending &&
                    (manual
                      ? Boolean(manualLabel.trim())
                      : activeStep === 3 && Boolean(curriculumId))
                  )
                    void confirm()
                }}
              >
                <GlassFill />
                <h2 ref={stepHeading} tabIndex={-1}>
                  {manual ? 'Tu carrera' : QUESTIONS[activeStep]}
                </h2>

                {!manual && activeStep === 0 && (
                  <>
                    {institutions.error ? (
                      <ErrorState
                        error={institutions.error as Error}
                        onRetry={() => void institutions.refetch()}
                      />
                    ) : (
                      <Choice
                        legend="Universidad"
                        options={(institutions.data ?? []).map((i) => ({
                          id: i.id,
                          label: i.name,
                          hint: i.shortName,
                        }))}
                        loading={institutions.isLoading}
                        value={institutionId}
                        onChange={(id) => {
                          // Chosen by hand: what was saved before no longer replaces it.
                          seeded.current = true
                          if (id !== institutionId) {
                            setInstitutionId(id)
                            setUnitId(null)
                            setProgramId(null)
                            setCurriculumId(null)
                          }
                        }}
                        onPick={() => setActiveStep(1)}
                      />
                    )}
                  </>
                )}

                {!manual && activeStep === 1 && (
                  <>
                    {units.error ? (
                      <ErrorState
                        error={units.error as Error}
                        onRetry={() => void units.refetch()}
                      />
                    ) : (
                      <Choice
                        legend="Facultad o regional"
                        options={(units.data ?? []).map((u) => ({ id: u.id, label: u.name }))}
                        loading={units.isLoading}
                        value={unitId}
                        onChange={(id) => {
                          if (id !== unitId) {
                            setUnitId(id)
                            setProgramId(null)
                            setCurriculumId(null)
                          }
                        }}
                        onPick={() => setActiveStep(2)}
                      />
                    )}
                  </>
                )}

                {!manual && activeStep === 2 && (
                  <>
                    {programs.error ? (
                      <ErrorState
                        error={programs.error as Error}
                        onRetry={() => void programs.refetch()}
                      />
                    ) : (
                      <Choice
                        legend="Carrera"
                        options={(programs.data ?? []).map((p) => ({
                          id: p.id,
                          label: p.name,
                        }))}
                        loading={programs.isLoading}
                        value={programId}
                        onChange={(id) => {
                          if (id !== programId) {
                            setProgramId(id)
                            setCurriculumId(null)
                          }
                        }}
                        onPick={() => setActiveStep(3)}
                      />
                    )}
                  </>
                )}

                {!manual && activeStep === 3 && (
                  <>
                    {curricula.error ? (
                      <ErrorState
                        error={curricula.error as Error}
                        onRetry={() => void curricula.refetch()}
                      />
                    ) : (
                      <Choice
                        legend="Plan de estudios"
                        options={(curricula.data ?? []).map((c) => ({
                          id: c.id,
                          label: c.version,
                          detail: c.name,
                        }))}
                        loading={curricula.isLoading}
                        value={curriculumId}
                        onChange={setCurriculumId}
                      />
                    )}
                  </>
                )}

                {manual ? (
                  <TextField
                    label="Carrera y universidad"
                    placeholder="Psicología — UBA"
                    value={manualLabel}
                    onChange={(e) => setManualLabel(e.target.value)}
                    required
                  />
                ) : null}

                {save.error ? (
                  <p role="alert" className="blue-onboarding-error">
                    {(save.error as Error).message}
                  </p>
                ) : null}

                <div className="blue-onboarding-actions">
                  {!manual && activeStep > 0 ? (
                    <Button
                      variant="secondary"
                      size="lg"
                      type="button"
                      onClick={() => setActiveStep((step) => Math.max(0, step - 1))}
                    >
                      <ArrowLeft size={16} aria-hidden="true" /> Anterior
                    </Button>
                  ) : null}
                  {/* A step that pre-selected its only option (one facultad,
                      one plan) left the student nothing to press but the
                      stepper. Every step but the last says how to go on. */}
                  {!manual && activeStep < STEPS.length - 1 ? (
                    <Button
                      variant="primary"
                      size="lg"
                      type="button"
                      disabled={!stepDone[activeStep]}
                      onClick={() =>
                        setActiveStep((step) => Math.min(STEPS.length - 1, step + 1))
                      }
                    >
                      Siguiente
                    </Button>
                  ) : null}
                  {(manual || activeStep === 3) && (
                    <Button
                      variant="primary"
                      size="lg"
                      type="submit"
                      disabled={
                        save.isPending || (manual ? !manualLabel.trim() : !curriculumId)
                      }
                    >
                      {save.isPending ? 'Guardando…' : 'Guardar y continuar'}
                    </Button>
                  )}
                </div>
                <button
                  type="button"
                  className="quiet-link mt-3"
                  onClick={() => {
                    seeded.current = true
                    setManual((previous) => !previous)
                  }}
                >
                  {manual ? 'Volver a elegir del catálogo' : 'No encuentro mi carrera'}
                </button>
              </form>
            </section>

            <aside className="blue-onboarding-aside" aria-label="Espacio de trabajo">
              {workspacePlace}{' '}
              <button type="button" onClick={workspace.change}>
                Cambiar espacio de trabajo
              </button>
            </aside>
          </div>
        )}
      </div>
    </main>
  )
}

interface Option {
  id: string
  label: string
  /** Always visible, small, under the label. */
  hint?: string
  /** Long reference text, collapsed behind "Ver detalle". */
  detail?: string
}

/** "Por ahora tenemos planes de UNR y UTN." — from the data, so it stays true. */
function coverageLine(shortNames: string[]): string | null {
  const names = [...shortNames].sort((a, b) => a.localeCompare(b, 'es'))
  if (names.length === 0) return null
  const list =
    names.length === 1
      ? names[0]!
      : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
  return `Por ahora tenemos planes de ${list}.`
}

/**
 * A radio group rendered as rows.
 *
 * Real `<input type="radio">` inside a `<fieldset>` — arrow keys, form semantics
 * and screen-reader grouping come for free, and the visual treatment is entirely
 * in the label.
 */
function Choice({
  legend,
  options,
  value,
  onChange,
  onPick,
  loading,
}: {
  legend: string
  options: Option[]
  value: string | null
  onChange: (id: string) => void
  /** Chosen for good: a click, a tap, Enter or the space bar. The arrows only go through them. */
  onPick?: () => void
  loading?: boolean
}) {
  const byArrow = useRef(false)

  return (
    <fieldset
      aria-busy={loading}
      className="blue-onboarding-options"
      onKeyDown={(event) => {
        byArrow.current = event.key.startsWith('Arrow')
        // A browser says nothing when the one already chosen is pressed again.
        if (!value || !onPick || !['Enter', ' '].includes(event.key)) return
        event.preventDefault()
        onPick()
      }}
      // Let go of the arrow and it is over: a screen reader presses with neither key nor pointer.
      onKeyUp={() => (byArrow.current = false)}
    >
      <legend className="sr-only">{legend}</legend>

      {loading ? (
        <p role="status" className="text-ink-muted py-3 text-sm">
          Cargando opciones…
        </p>
      ) : options.length === 0 ? (
        <p className="text-ink-muted py-2 text-sm">
          No hay opciones. Seguí con “No encuentro mi carrera”.
        </p>
      ) : (
        options.map((option) => (
          <div key={option.id}>
            <label>
              <input
                type="radio"
                name={legend}
                value={option.id}
                checked={value === option.id}
                onChange={() => {
                  onChange(option.id)
                  if (!byArrow.current) onPick?.()
                }}
                // The sole faculty/plan is preselected by the catalog. Clicking
                // that already-checked radio does not fire change, but should
                // still advance the wizard to the next step.
                onClick={() => {
                  if (value === option.id && !byArrow.current) onPick?.()
                }}
              />
              <span className="min-w-0 flex-1">
                <span className="text-ink block text-sm">{option.label}</span>
                {option.hint ? (
                  <span className="text-ink-muted block text-xs">{option.hint}</span>
                ) : null}
              </span>
            </label>
            {option.detail ? (
              <details className="text-ink-muted px-3 pt-1 text-xs">
                <summary className="py-1.5">Ver detalle</summary>
                <p className="pb-1">{option.detail}</p>
              </details>
            ) : null}
          </div>
        ))
      )}
    </fieldset>
  )
}
