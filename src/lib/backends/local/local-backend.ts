import type {
  AcademicContext,
  AcademicItem,
  AcademicUnit,
  Curriculum,
  Institution,
  ManualSubject,
  Program,
  Resource,
  UserSubjectState,
} from '@/domain/types'
import { EMPTY_STUDY, readStudy, type StudyData } from '@/domain/study-data'
import {
  applyManualBatch,
  applyStatusBatch,
  assertUniformBatch,
  normalizeContextInput,
  normalizeItemInput,
  normalizeItemPatch,
  normalizeManualSubjectInput,
  normalizeResourceInput,
  unknownManualIds,
} from '@/lib/backends/normalize'
import { backendError } from '@/lib/backends/types'
import type {
  AddManualSubjectInput,
  CampusBackend,
  CreateItemInput,
  CreateResourceInput,
  CurriculumBundle,
  SaveContextInput,
  SetSubjectStatusInput,
  UpdateItemPatch,
} from '@/lib/backends/types'
import type { VaultAccess } from '@/lib/vault/vault-access'

import { store } from './academic-store'
import {
  toAcademicUnit,
  toCurriculum,
  toCurriculumSubject,
  toInstitution,
  toPrerequisiteEdges,
  toProgram,
} from './catalog'
import type { PortableCatalog } from './catalog'
import { ulid } from './ulid'

/**
 * LOCAL-003 — the whole backend, over a folder the student chose.
 *
 * No account, no network, no Supabase. Every method here has a hook calling it;
 * there is nothing a screen does not use.
 *
 * Reference data (institutions → curricula) is READ from the portable catalog.
 * The student's own data lives in four readable JSON files under
 * `.campus/academic/`, written one at a time, atomically, through the vault.
 */
export class LocalBackend implements CampusBackend {
  readonly kind = 'local' as const

  private readonly vault: VaultAccess
  private readonly source: PortableCatalog

  constructor(vault: VaultAccess, source: PortableCatalog) {
    this.vault = vault
    this.source = source
  }

  // ------------------------------------------------------------------ catalog

  catalog = {
    institutions: async (): Promise<Institution[]> =>
      this.source.institutions.map(toInstitution),

    academicUnits: async (institutionId: string): Promise<AcademicUnit[]> => {
      const institution = this.source.institutions.find((i) => i.slug === institutionId)
      return (institution?.academicUnits ?? []).map((u) => toAcademicUnit(u, institutionId))
    },

    programs: async (academicUnitId: string): Promise<Program[]> => {
      for (const institution of this.source.institutions) {
        const unit = institution.academicUnits.find((u) => u.slug === academicUnitId)
        if (unit) return unit.programs.map((p) => toProgram(p, academicUnitId))
      }
      return []
    },

    curricula: async (programId: string): Promise<Curriculum[]> => {
      const out: Curriculum[] = []
      for (const raw of this.source.curricula.values()) {
        if (raw.program.slug === programId) out.push(toCurriculum(raw))
      }
      return out.sort((a, b) => a.version.localeCompare(b.version))
    },

    curriculumBundle: async (curriculumId: string): Promise<CurriculumBundle> => {
      const raw = this.source.curricula.get(curriculumId)
      if (!raw) {
        return {
          curriculum: null,
          programName: null,
          subjects: [],
          prerequisites: [],
          // An absent plan is not a plan without correlativas. Saying `true`
          // here would let a missing plan render as "nothing blocks you".
          prerequisitesKnown: false,
          prerequisitesNote: 'No encontramos este plan en el catálogo.',
        }
      }

      return {
        curriculum: toCurriculum(raw),
        programName: raw.program.name,
        subjects: raw.subjects.map((s) => toCurriculumSubject(s, raw.id)),
        prerequisites: toPrerequisiteEdges(raw),
        // Carried through from the catalog, which carried it from the research
        // provenance. Never re-derived from the edge list.
        prerequisitesKnown: raw.prerequisitesKnown,
        prerequisitesNote: raw.prerequisitesNote,
      }
    },
  }

  // ----------------------------------------------------------------- academic

  academic = {
    context: async (): Promise<AcademicContext | null> => {
      const { value } = await store.read<AcademicContext | null>(
        this.vault,
        'context',
        'context',
        null,
      )
      return value
    },

    saveContext: async (input: SaveContextInput): Promise<AcademicContext> => {
      const clean = normalizeContextInput(input)
      const next: AcademicContext = {
        id: 'local',
        institutionId: clean.institutionId,
        academicUnitId: clean.academicUnitId,
        programId: clean.programId,
        curriculumId: clean.curriculumId,
        unmappedLabel: clean.unmappedLabel,
        isActive: true,
      }
      await store.update<AcademicContext | null>(
        this.vault,
        'context',
        'context',
        null,
        () => next,
      )
      return next
    },

    subjectStates: async (): Promise<UserSubjectState[]> => {
      const { value } = await store.read<UserSubjectState[]>(
        this.vault,
        'subject-state',
        'states',
        [],
      )
      return value
    },

    setSubjectStatus: async (input: SetSubjectStatusInput): Promise<void> => {
      await this.academic.setSubjectStatuses([input])
    },

    setSubjectStatuses: async (inputs: SetSubjectStatusInput[]): Promise<void> => {
      if (inputs.length === 0) return
      // One file per call: a batch is all catalog or all manual, so the write
      // below is a single atomic replace and never a half-saved year.
      if (assertUniformBatch(inputs)) {
        await store.update<ManualSubject[]>(
          this.vault,
          'manual-subjects',
          'subjects',
          [],
          (subjects) => {
            const [unknown] = unknownManualIds(subjects, inputs)
            if (unknown !== undefined) {
              backendError(
                'No encontramos esa materia en tu vault',
                `unknown manual subject ${unknown}`,
              )
            }
            return applyManualBatch(subjects, inputs)
          },
        )
        return
      }

      await store.update<UserSubjectState[]>(
        this.vault,
        'subject-state',
        'states',
        [],
        (states) => applyStatusBatch(states, inputs, new Date()),
      )
    },

    manualSubjects: async (): Promise<ManualSubject[]> => {
      const { value } = await store.read<ManualSubject[]>(
        this.vault,
        'manual-subjects',
        'subjects',
        [],
      )
      return value
    },

    addManualSubject: async (input: AddManualSubjectInput): Promise<ManualSubject> => {
      const clean = normalizeManualSubjectInput(input)
      const subject: ManualSubject = {
        id: ulid(),
        name: clean.name,
        yearLevel: clean.yearLevel,
        term: clean.term,
        status: null,
        grade: null,
      }
      await store.update<ManualSubject[]>(
        this.vault,
        'manual-subjects',
        'subjects',
        [],
        (subjects) => [...subjects, subject],
      )
      return subject
    },

    removeManualSubject: async (id: string): Promise<void> => {
      await store.update<ManualSubject[]>(
        this.vault,
        'manual-subjects',
        'subjects',
        [],
        (subjects) => subjects.filter((s) => s.id !== id),
      )
    },
  }

  // -------------------------------------------------------------------- items

  items = {
    list: async (): Promise<AcademicItem[]> => {
      const { value } = await store.read<AcademicItem[]>(this.vault, 'items', 'items', [])
      return value
    },

    create: async (input: CreateItemInput): Promise<AcademicItem> => {
      const clean = normalizeItemInput(input)
      const item: AcademicItem = {
        id: ulid(),
        curriculumSubjectId: clean.curriculumSubjectId,
        kind: clean.kind,
        title: clean.title,
        startsAt: null,
        dueAt: clean.dueAt,
        status: 'open',
        notes: clean.notes,
      }
      await store.update<AcademicItem[]>(this.vault, 'items', 'items', [], (items) => [
        ...items,
        item,
      ])
      return item
    },

    update: async (id: string, patch: UpdateItemPatch): Promise<AcademicItem> => {
      const clean = normalizeItemPatch(patch)
      const box: { updated?: AcademicItem } = {}
      await store.update<AcademicItem[]>(this.vault, 'items', 'items', [], (items) => {
        const current = items.find((i) => i.id === id)
        if (!current) backendError('No encontramos esa fecha', `unknown item ${id}`)
        const next: AcademicItem = { ...current, ...clean }
        box.updated = next
        return items.map((i) => (i.id === id ? next : i))
      })
      return box.updated!
    },

    setDone: async (id: string, done: boolean): Promise<void> => {
      await store.update<AcademicItem[]>(this.vault, 'items', 'items', [], (items) => {
        if (!items.some((i) => i.id === id)) {
          backendError('No encontramos esa fecha en tu vault', `unknown item ${id}`)
        }
        return items.map((i) => (i.id === id ? { ...i, status: done ? 'done' : 'open' } : i))
      })
    },

    remove: async (id: string): Promise<void> => {
      await store.update<AcademicItem[]>(this.vault, 'items', 'items', [], (items) =>
        items.filter((i) => i.id !== id),
      )
    },
  }

  // -------------------------------------------------------------------- study

  study = {
    get: async (): Promise<StudyData> => {
      const { value } = await store.read<StudyData>(this.vault, 'study', 'study', EMPTY_STUDY)
      return readStudy(value)
    },

    update: async (change: (current: StudyData) => StudyData): Promise<StudyData> => {
      let next = EMPTY_STUDY
      await store.update<StudyData>(this.vault, 'study', 'study', EMPTY_STUDY, (current) => {
        next = change(readStudy(current))
        return next
      })
      return next
    },
  }

  // ---------------------------------------------------------------- resources

  resources = {
    list: async (): Promise<Resource[]> => {
      const { value } = await store.read<Resource[]>(this.vault, 'resources', 'resources', [])
      return value
    },

    create: async (input: CreateResourceInput): Promise<Resource> => {
      // Files would be copied into the vault (`Materiales/<materia>/`); the vault
      // cannot write binary yet, so a Local workspace offers no upload (no
      // `files` capability) and refuses one that arrives anyway.
      if (input.kind === 'file') {
        backendError(
          'No pudimos subir el archivo',
          'Subir archivos está disponible en Campus Cloud.',
        )
      }
      const clean = normalizeResourceInput(input)
      const resource: Resource = {
        id: ulid(),
        curriculumSubjectId: clean.curriculumSubjectId,
        kind: clean.kind,
        title: clean.title,
        url: clean.url,
        storagePath: null,
        body: clean.body,
        createdAt: new Date().toISOString(),
      }
      await store.update<Resource[]>(this.vault, 'resources', 'resources', [], (all) => [
        ...all,
        resource,
      ])
      return resource
    },

    remove: async (id: string): Promise<void> => {
      await store.update<Resource[]>(this.vault, 'resources', 'resources', [], (all) =>
        all.filter((r) => r.id !== id),
      )
    },
  }
}
