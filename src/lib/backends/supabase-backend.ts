import {
  toAcademicContext,
  toAcademicItem,
  toAcademicUnit,
  toCurriculum,
  toCurriculumSubject,
  toInstitution,
  toManualSubject,
  toPrerequisiteEdge,
  toProgram,
  toResource,
  toUserSubjectState,
  type AcademicContextRow,
  type AcademicItemRow,
  type AcademicUnitRow,
  type CurriculumRow,
  type CurriculumSubjectRow,
  type InstitutionRow,
  type ManualSubjectRow,
  type PrerequisiteRow,
  type ProgramRow,
  type ResourceRow,
  type UserSubjectStateRow,
} from '@/lib/db/mappers'
import type { SupabaseClient } from '@supabase/supabase-js'

import { supabase as defaultClient } from '@/lib/supabase'
import { readStudy, type StudyData } from '@/domain/study-data'
import type { PrerequisiteEdge } from '@/domain/types'

import { removeUploads } from './cloud-files'

import {
  assertUniformBatch,
  completedAtFor,
  cursadaChange,
  nextManualStatus,
  normalizeContextInput,
  normalizeItemInput,
  normalizeItemPatch,
  normalizeManualSubjectInput,
  normalizeResourceInput,
} from './normalize'
import { materialStoragePath } from '@/domain/material-file'
import {
  backendError,
  FEEDBACK_MAX,
  type CampusBackend,
  type CurriculumBundle,
  type SetSubjectStatusInput,
} from './types'

/**
 * The CLOUD backend: Supabase Auth + Postgres + RLS.
 *
 * This is the POC's behaviour, moved behind the seam without changing it. Row
 * filtering is RLS's job, not this file's — the queries deliberately do not add
 * `.eq('user_id', ...)` guards, because the database enforces ownership and
 * `tests/db/rls.test.ts` proves it.
 *
 * This module and `src/lib/db/**` are the ONLY places allowed to know Postgres
 * column names.
 */

const ITEM_COLUMNS =
  'id, curriculum_subject_id, manual_subject_id, kind, title, starts_at, due_at, status, notes'
const RESOURCE_COLUMNS =
  'id, curriculum_subject_id, manual_subject_id, kind, title, url, storage_path, mime_type, size_bytes, body, created_at'

/** Postgres: another device wrote the first row a moment before. */
const UNIQUE_VIOLATION = '23505'

/** Private bucket; RLS on storage.objects keys every object under `<auth.uid()>/`. */
const MATERIALS_BUCKET = 'materials'
/** Signed links to open a file live an hour. */
const SIGNED_URL_SECONDS = 60 * 60
const MANUAL_COLUMNS = 'id, name, year_level, term, status, grade'
const CONTEXT_COLUMNS =
  'id, institution_id, academic_unit_id, program_id, curriculum_id, unmapped_label, is_active'

async function requireUserId(supabase: SupabaseClient): Promise<string> {
  const { data } = await supabase.auth.getUser()
  const id = data.user?.id
  if (!id) backendError('Sesión', 'no hay una sesión activa')
  return id
}

/**
 * Which column holds an item's or resource's subject.
 *
 * `curriculum_subject_id` references the catalog and cannot hold a subject the
 * student typed in, so those live in `manual_subject_id`. The domain sees one
 * `curriculumSubjectId` either way.
 */
async function subjectColumns(supabase: SupabaseClient, subjectId: string | null) {
  if (subjectId === null) return { curriculum_subject_id: null, manual_subject_id: null }
  const { data, error } = await supabase
    .from('user_manual_subjects')
    .select('id')
    .eq('id', subjectId)
    .maybeSingle()
  if (error) backendError('No pudimos verificar la materia', error.message)
  return data
    ? { curriculum_subject_id: null, manual_subject_id: subjectId }
    : { curriculum_subject_id: subjectId, manual_subject_id: null }
}

export function createSupabaseBackend(client?: SupabaseClient): CampusBackend {
  // Injected only by the conformance suite, which needs a client carrying a
  // real test user's JWT so RLS applies exactly as it does in the app. The
  // default is the module singleton, so production behaviour is unchanged.
  const supabase = client ?? defaultClient

  /** The study document and its version; null when there is none yet. */
  async function studyRow() {
    const { data, error } = await supabase
      .from('user_study')
      .select('data, version')
      .maybeSingle()
    if (error) backendError('No pudimos cargar tu plan de estudio', error.message)
    const row = data as { data: Partial<StudyData>; version: number } | null
    return { data: readStudy(row?.data ?? null), version: row?.version ?? null }
  }

  async function setSubjectStatuses(inputs: SetSubjectStatusInput[]): Promise<void> {
    if (inputs.length === 0) return
    const userId = await requireUserId(supabase)

    if (assertUniformBatch(inputs)) {
      // Read the rows, change them in memory, write them back as ONE upsert:
      // a year is entirely saved or not at all, and an unknown id is an error
      // instead of an update that quietly matched nothing.
      const { data, error } = await supabase.from('user_manual_subjects').select(MANUAL_COLUMNS)
      if (error) backendError('No pudimos actualizar la materia', error.message)
      const byId = new Map((data as ManualSubjectRow[]).map((r) => [r.id, r]))

      const rows = inputs.map((input) => {
        const row = byId.get(input.curriculumSubjectId)
        if (!row) {
          backendError(
            'No encontramos esa materia',
            `unknown manual subject ${input.curriculumSubjectId}`,
          )
        }
        const next = nextManualStatus(toManualSubject(row), input)
        return {
          id: row.id,
          user_id: userId,
          name: row.name,
          year_level: row.year_level,
          term: row.term,
          status: next.status,
          grade: next.grade,
        }
      })
      const { error: writeError } = await supabase
        .from('user_manual_subjects')
        .upsert(rows, { onConflict: 'id' })
      if (writeError) backendError('No pudimos actualizar la materia', writeError.message)
      return
    }

    // `null` clears the row: `available` and `pending` are derived, never stored.
    const cleared = inputs.filter((i) => i.status === null)
    if (cleared.length > 0) {
      const { error } = await supabase
        .from('user_subject_states')
        .delete()
        .eq('user_id', userId)
        .in(
          'curriculum_subject_id',
          cleared.map((i) => i.curriculumSubjectId),
        )
      if (error) backendError('No pudimos actualizar la materia', error.message)
    }

    // Rows are written in groups with the same keys: one upsert with mixed keys
    // would send `null` for a missing grade and wipe the stored one.
    const now = new Date()
    const rows = inputs
      .filter((i) => i.status !== null)
      .map((input) => {
        const { startedAt, failedFinals } = cursadaChange(input)
        return {
          user_id: userId,
          curriculum_subject_id: input.curriculumSubjectId,
          status: input.status!,
          ...(input.grade === undefined ? {} : { grade: input.grade }),
          ...(startedAt === undefined ? {} : { started_at: startedAt }),
          ...(failedFinals === undefined ? {} : { failed_finals: failedFinals }),
          completed_at: completedAtFor(input.status!, now),
        }
      })
    const groups = new Map<string, typeof rows>()
    for (const row of rows) {
      const keys = Object.keys(row).join()
      groups.set(keys, [...(groups.get(keys) ?? []), row])
    }
    for (const group of groups.values()) {
      const { error } = await supabase
        .from('user_subject_states')
        .upsert(group, { onConflict: 'user_id,curriculum_subject_id' })
      if (error) backendError('No pudimos actualizar la materia', error.message)
    }
  }

  return {
    kind: 'cloud',

    catalog: {
      async institutions() {
        const { data, error } = await supabase
          .from('institutions')
          .select('id, slug, name, short_name, country')
          .order('name')
        if (error) backendError('No pudimos cargar las universidades', error.message)
        return (data as InstitutionRow[]).map(toInstitution)
      },

      async academicUnits(institutionId) {
        const { data, error } = await supabase
          .from('academic_units')
          .select('id, institution_id, parent_id, kind, name, slug')
          .eq('institution_id', institutionId)
          .order('name')
        if (error) backendError('No pudimos cargar las facultades', error.message)
        return (data as AcademicUnitRow[]).map(toAcademicUnit)
      },

      async programs(academicUnitId) {
        const { data, error } = await supabase
          .from('programs')
          .select('id, academic_unit_id, name, degree_type, duration_hint')
          .eq('academic_unit_id', academicUnitId)
          .order('name')
        if (error) backendError('No pudimos cargar las carreras', error.message)
        return (data as ProgramRow[]).map(toProgram)
      },

      async curricula(programId) {
        const { data, error } = await supabase
          .from('curricula')
          .select('id, program_id, name, version, source_url, source_kind, source_fetched_at')
          .eq('program_id', programId)
          .order('version', { ascending: false })
        if (error) backendError('No pudimos cargar los planes', error.message)
        return (data as CurriculumRow[]).map(toCurriculum)
      },

      async curriculumBundle(curriculumId): Promise<CurriculumBundle> {
        const [curriculumResult, subjectsResult] = await Promise.all([
          supabase
            .from('curricula')
            .select(
              'id, program_id, name, version, source_url, source_kind, source_fetched_at, prerequisites_known, prerequisites_note, programs (name)',
            )
            .eq('id', curriculumId)
            // `maybeSingle`, not `single`. A plan we do not have is a QUESTION
            // with an answer — "we do not know your correlativas" — not a
            // database error. `single()` threw, so the cloud adapter exploded
            // where the local one answered UNKNOWN: the exact behavioural drift
            // the conformance suite exists to catch.
            .maybeSingle(),
          supabase
            .from('curriculum_subjects')
            .select(
              'id, curriculum_id, subject_id, year_level, term, credits, elective, display_order, subjects (code, name, normalized_name)',
            )
            .eq('curriculum_id', curriculumId)
            .order('year_level')
            .order('display_order'),
        ])

        if (curriculumResult.error)
          backendError('No pudimos cargar el plan', curriculumResult.error.message)

        if (!curriculumResult.data) {
          // Identical to LocalBackend's answer for an unknown plan. An absent
          // plan must never read as "nothing blocks you".
          return {
            curriculum: null,
            programName: null,
            subjects: [],
            prerequisites: [],
            prerequisitesKnown: false,
            prerequisitesNote: 'No encontramos este plan en el catálogo.',
          }
        }
        if (subjectsResult.error)
          backendError('No pudimos cargar las materias', subjectsResult.error.message)

        const subjects = (subjectsResult.data as unknown as CurriculumSubjectRow[]).map(
          toCurriculumSubject,
        )

        // Edges are scoped to this curriculum's subjects, so a plan version can
        // never pull correlativas from another version.
        const ids = subjects.map((s) => s.id)
        let prerequisites: PrerequisiteEdge[] = []
        if (ids.length > 0) {
          const { data, error } = await supabase
            .from('prerequisites')
            .select('curriculum_subject_id, required_curriculum_subject_id, kind, requires')
            .in('curriculum_subject_id', ids)
          if (error) backendError('No pudimos cargar las correlativas', error.message)
          prerequisites = (data as PrerequisiteRow[]).map(toPrerequisiteEdge)
        }

        // PostgREST embeds arrive as an object or a single-element array depending
        // on how the relationship is inferred; accept both.
        const curriculumRow = curriculumResult.data as unknown as CurriculumRow & {
          programs: { name: string } | { name: string }[] | null
        }
        const embedded = curriculumRow.programs
        const programName = Array.isArray(embedded)
          ? (embedded[0]?.name ?? null)
          : (embedded?.name ?? null)

        return {
          curriculum: toCurriculum(curriculumRow),
          programName,
          // Read, never derived from `prerequisites.length`. An empty edge list
          // is the one thing this flag exists to disambiguate, so deriving it
          // from that list would answer the question with the question.
          prerequisitesKnown: curriculumRow.prerequisites_known,
          prerequisitesNote: curriculumRow.prerequisites_note,
          subjects,
          prerequisites,
        }
      },
    },

    academic: {
      async context() {
        const { data, error } = await supabase
          .from('user_academic_contexts')
          .select(CONTEXT_COLUMNS)
          .eq('is_active', true)
          .maybeSingle()
        if (error) backendError('No pudimos cargar tu contexto académico', error.message)
        return data ? toAcademicContext(data as AcademicContextRow) : null
      },

      async saveContext(rawInput) {
        const input = normalizeContextInput(rawInput)
        const userId = await requireUserId(supabase)

        // One active context per user is a unique index, so the old one has to be
        // deactivated before the new one can be inserted. Those are two writes, and
        // if the second fails the student must not be left with NO active context
        // (every screen then reads "no elegiste tu carrera"). So remember which one
        // was active and put it back on failure.
        const { data: previous, error: lookupError } = await supabase
          .from('user_academic_contexts')
          .select('id')
          .eq('user_id', userId)
          .eq('is_active', true)
          .maybeSingle()
        if (lookupError) backendError('No pudimos guardar tu carrera', lookupError.message)

        const { error: deactivateError } = await supabase
          .from('user_academic_contexts')
          .update({ is_active: false })
          .eq('user_id', userId)
          .eq('is_active', true)
        if (deactivateError)
          backendError('No pudimos guardar tu carrera', deactivateError.message)

        const { data, error } = await supabase
          .from('user_academic_contexts')
          .insert({
            user_id: userId,
            institution_id: input.institutionId,
            academic_unit_id: input.academicUnitId,
            program_id: input.programId,
            curriculum_id: input.curriculumId,
            unmapped_label: input.unmappedLabel,
            is_active: true,
          })
          .select(CONTEXT_COLUMNS)
          .single()
        if (error) {
          if (previous) {
            await supabase
              .from('user_academic_contexts')
              .update({ is_active: true })
              .eq('id', (previous as { id: string }).id)
          }
          backendError('No pudimos guardar tu carrera', error.message)
        }

        return toAcademicContext(data as AcademicContextRow)
      },

      async subjectStates() {
        const { data, error } = await supabase
          .from('user_subject_states')
          .select(
            'curriculum_subject_id, status, grade, started_at, failed_finals, completed_at, notes',
          )
        if (error) backendError('No pudimos cargar tu progreso', error.message)
        return (data as UserSubjectStateRow[]).map(toUserSubjectState)
      },

      setSubjectStatus: (input) => setSubjectStatuses([input]),

      setSubjectStatuses,

      async manualSubjects() {
        const { data, error } = await supabase
          .from('user_manual_subjects')
          .select(MANUAL_COLUMNS)
          .order('created_at', { ascending: true })
        if (error) backendError('No pudimos cargar tus materias', error.message)
        return (data as ManualSubjectRow[]).map(toManualSubject)
      },

      async addManualSubject(rawInput) {
        const input = normalizeManualSubjectInput(rawInput)
        const userId = await requireUserId(supabase)
        const { data, error } = await supabase
          .from('user_manual_subjects')
          .insert({
            user_id: userId,
            name: input.name,
            year_level: input.yearLevel,
            term: input.term,
          })
          .select(MANUAL_COLUMNS)
          .single()
        if (error) backendError('No pudimos guardar la materia', error.message)
        return toManualSubject(data as ManualSubjectRow)
      },

      async removeManualSubject(id) {
        const { error } = await supabase.from('user_manual_subjects').delete().eq('id', id)
        if (error) backendError('No pudimos borrar la materia', error.message)
      },
    },

    items: {
      async list() {
        const { data, error } = await supabase
          .from('academic_items')
          .select(ITEM_COLUMNS)
          .order('due_at', { ascending: true, nullsFirst: false })
        if (error) backendError('No pudimos cargar tus entregas', error.message)
        return (data as AcademicItemRow[]).map(toAcademicItem)
      },

      async create(input) {
        const userId = await requireUserId(supabase)
        const clean = normalizeItemInput(input)
        const { data, error } = await supabase
          .from('academic_items')
          .insert({
            user_id: userId,
            title: clean.title,
            kind: clean.kind,
            ...(await subjectColumns(supabase, clean.curriculumSubjectId)),
            due_at: clean.dueAt,
            notes: clean.notes,
          })
          .select(ITEM_COLUMNS)
          .single()
        if (error) backendError('No pudimos guardar la entrega', error.message)
        return toAcademicItem(data as AcademicItemRow)
      },

      async update(id, patch) {
        const clean = normalizeItemPatch(patch)
        const row: Record<string, unknown> = {}
        if (clean.title !== undefined) row.title = clean.title
        if (clean.kind !== undefined) row.kind = clean.kind
        if (clean.startsAt !== undefined) row.starts_at = clean.startsAt
        if (clean.dueAt !== undefined) row.due_at = clean.dueAt
        if (clean.notes !== undefined) row.notes = clean.notes
        if (clean.status !== undefined) row.status = clean.status
        // Both subject columns are written together, so the one-subject check
        // and the (manual_subject_id, user_id) owner key hold after a move.
        if (clean.curriculumSubjectId !== undefined)
          Object.assign(row, await subjectColumns(supabase, clean.curriculumSubjectId))

        const query =
          Object.keys(row).length === 0
            ? supabase.from('academic_items').select(ITEM_COLUMNS).eq('id', id)
            : supabase.from('academic_items').update(row).eq('id', id).select(ITEM_COLUMNS)
        const { data, error } = await query.maybeSingle()
        if (error) backendError('No pudimos guardar los cambios', error.message)
        if (!data) backendError('No encontramos esa fecha', `unknown item ${id}`)
        return toAcademicItem(data as AcademicItemRow)
      },

      async setDone(id, done) {
        const { error } = await supabase
          .from('academic_items')
          .update({ status: done ? 'done' : 'open' })
          .eq('id', id)
        if (error) backendError('No pudimos actualizar la entrega', error.message)
      },

      async remove(id) {
        const { error } = await supabase.from('academic_items').delete().eq('id', id)
        if (error) backendError('No pudimos borrar la entrega', error.message)
      },
    },

    resources: {
      async list() {
        const { data, error } = await supabase
          .from('resources')
          .select(RESOURCE_COLUMNS)
          .order('created_at', { ascending: false })
        if (error) backendError('No pudimos cargar tu material', error.message)
        return (data as ResourceRow[]).map(toResource)
      },

      async create(input) {
        const userId = await requireUserId(supabase)
        const clean = normalizeResourceInput(input)
        const subject = await subjectColumns(supabase, clean.curriculumSubjectId)

        // A file is uploaded first, then recorded; if the row is refused the
        // object is taken back out, so nothing is left behind unreferenced.
        let file: { storage_path: string; mime_type: string; size_bytes: number } | null = null
        if (input.kind === 'file') {
          const path = materialStoragePath(userId, crypto.randomUUID(), input.file.name)
          const { error: uploadError } = await supabase.storage
            .from(MATERIALS_BUCKET)
            .upload(path, input.file, { contentType: input.file.type, upsert: false })
          if (uploadError) backendError('No pudimos subir el archivo', uploadError.message)
          file = { storage_path: path, mime_type: input.file.type, size_bytes: input.file.size }
        }

        const { data, error } = await supabase
          .from('resources')
          .insert({
            user_id: userId,
            title: clean.title,
            kind: clean.kind,
            ...subject,
            url: clean.url,
            body: clean.body,
            ...(file ?? {}),
          })
          .select(RESOURCE_COLUMNS)
          .single()
        if (error) {
          if (file) await supabase.storage.from(MATERIALS_BUCKET).remove([file.storage_path])
          backendError('No pudimos guardar el material', error.message)
        }
        return toResource(data as ResourceRow)
      },

      async remove(id) {
        const { data: row, error: readError } = await supabase
          .from('resources')
          .select('storage_path')
          .eq('id', id)
          .maybeSingle()
        if (readError) backendError('No pudimos borrar el material', readError.message)
        const { error } = await supabase.from('resources').delete().eq('id', id)
        if (error) backendError('No pudimos borrar el material', error.message)
        const path = (row as { storage_path: string | null } | null)?.storage_path
        if (path) {
          const { error: storageError } = await supabase.storage
            .from(MATERIALS_BUCKET)
            .remove([path])
          if (storageError) {
            backendError('Borramos el material, pero no su archivo', storageError.message)
          }
        }
      },

      files: {
        async openUrl(resource) {
          if (resource.kind !== 'file' || !resource.storagePath) {
            backendError('No pudimos abrir el archivo', 'Este material no es un archivo.')
          }
          const { data, error } = await supabase.storage
            .from(MATERIALS_BUCKET)
            .createSignedUrl(resource.storagePath, SIGNED_URL_SECONDS)
          if (error) backendError('No pudimos abrir el archivo', error.message)
          return data.signedUrl
        },
      },
    },

    study: {
      async get() {
        return (await studyRow()).data
      },

      // Two devices can be open at once: a write that finds another version reads it and
      // repeats the same change on top, so neither loses what the other did.
      async update(change) {
        for (let tries = 0; tries < 6; tries++) {
          const { data: current, version } = await studyRow()
          const next = change(current)
          const { data, error } =
            version === null
              ? await supabase.from('user_study').insert({ data: next }).select('version')
              : await supabase
                  .from('user_study')
                  .update({
                    data: next,
                    version: version + 1,
                    updated_at: new Date().toISOString(),
                  })
                  .eq('version', version)
                  .select('version')
          if (error && error.code !== UNIQUE_VIOLATION)
            backendError('No pudimos guardar tu plan de estudio', error.message)
          if (!error && data.length === 1) return next
        }
        return backendError('No pudimos guardar tu plan de estudio', 'cambió en otro lado')
      },
    },

    profile: {
      async get() {
        const userId = await requireUserId(supabase)
        const { data, error } = await supabase
          .from('profiles')
          .select('metrics_consent, metrics_consent_at')
          .eq('id', userId)
          .single()
        if (error) backendError('No pudimos cargar tu perfil', error.message)
        const row = data as { metrics_consent: boolean; metrics_consent_at: string | null }
        return { metricsConsent: row.metrics_consent, metricsConsentAt: row.metrics_consent_at }
      },

      async setMetricsConsent(consent) {
        const userId = await requireUserId(supabase)
        const { error } = await supabase
          .from('profiles')
          .update({
            metrics_consent: consent,
            metrics_consent_at: consent ? new Date().toISOString() : null,
          })
          .eq('id', userId)
        if (error) backendError('No pudimos guardar tu preferencia', error.message)
      },
    },

    account: {
      async delete() {
        const left = await removeUploads(supabase)
        if (left) backendError('No pudimos borrar tus archivos', left)
        const { error } = await supabase.rpc('delete_my_account')
        if (error) backendError('No pudimos borrar tu cuenta', error.message)
      },
    },

    feedback: {
      async send(input) {
        const body = input.body.trim()
        if (body.length === 0) backendError('No pudimos enviar tu mensaje', 'está vacío')
        if (body.length > FEEDBACK_MAX) {
          backendError(
            'No pudimos enviar tu mensaje',
            `tiene más de ${FEEDBACK_MAX} caracteres`,
          )
        }
        // No `.select()`: the table is write-only, there is nothing to read back.
        const { error } = await supabase.from('feedback').insert({
          body,
          route: input.route?.slice(0, 500) ?? null,
          app_version: input.appVersion?.slice(0, 50) ?? null,
        })
        if (error) backendError('No pudimos enviar tu mensaje', error.message)
      },
    },

    telemetry: {
      async record(name, ref) {
        const { error } = await supabase.from('product_events').insert({ name, ref })
        if (error) backendError('No pudimos registrar el evento', error.message)
      },
    },
  }
}
