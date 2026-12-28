import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { EMPTY_STUDY } from '@/domain/study-data'
import type { AcademicItem, Resource } from '@/domain/types'
import { saveProviderKey } from '@/features/assistant/storage'
import { dateOnlyDueAt } from '@/features/items/due'
import { BackendProvider } from '@/lib/backends/context'
import type { CampusBackend } from '@/lib/backends/types'
import { FilesProvider, type FilesAccess } from '@/lib/files/context'
import { memoryVaultAccess } from '@/lib/vault/memory-vault-access'

import { EXPORT_FORMAT_VERSION } from './export-data'
import { useDataExport } from './use-data-export'

const download = vi.hoisted(() => ({ file: vi.fn() }))
vi.mock('@/lib/download', () => ({
  downloadFile: (...args: unknown[]) => download.file(...args),
}))

const items: AcademicItem[] = [
  {
    id: 'i1',
    curriculumSubjectId: 'alg',
    kind: 'midterm',
    title: 'Parcial',
    startsAt: null,
    dueAt: dateOnlyDueAt(2026, 11, 18),
    status: 'open',
    notes: 'mis notas',
  },
  {
    id: 'i2',
    curriculumSubjectId: null,
    kind: 'task',
    title: 'Sin fecha',
    startsAt: null,
    dueAt: null,
    status: 'open',
    notes: null,
  },
]

/** Only what the export reads. */
function backend(over: { failItems?: boolean } = {}): CampusBackend {
  return {
    kind: 'local',
    academic: {
      context: async () => ({
        id: 'ctx',
        institutionId: 'utn',
        academicUnitId: null,
        programId: null,
        curriculumId: 'plan',
        unmappedLabel: null,
        isActive: true,
      }),
      subjectStates: async () => [
        {
          curriculumSubjectId: 'alg',
          status: 'passed',
          grade: 8,
          startedAt: null,
          completedAt: null,
          notes: null,
        },
      ],
      manualSubjects: async () => [],
    },
    items: {
      list: async () => {
        if (over.failItems) throw new Error('offline')
        return items
      },
    },
    resources: { list: async () => [] },
    study: { get: async () => EMPTY_STUDY },
  } as unknown as CampusBackend
}

const wrap =
  (value: CampusBackend, files: FilesAccess | null = null) =>
  ({ children }: { children: ReactNode }) => (
    <BackendProvider backend={value}>
      <FilesProvider access={files}>{children}</FilesProvider>
    </BackendProvider>
  )

beforeEach(() => download.file.mockReset())

describe('Descargar mis datos (JSON)', () => {
  it('writes every section, with the export date and the format version', async () => {
    const { result } = renderHook(() => useDataExport(), { wrapper: wrap(backend()) })

    await act(() => result.current.downloadAll({ workspace: 'local', folderName: 'Facu' }))

    expect(download.file).toHaveBeenCalledOnce()
    const [name, content, type] = download.file.mock.calls[0] as [string, string, string]
    expect(name).toMatch(/^campus-mis-datos-\d{4}-\d{2}-\d{2}\.json$/)
    expect(type).toBe('application/json;charset=utf-8')
    const data = JSON.parse(content)
    expect(data).toMatchObject({
      format: 'campus-export',
      version: EXPORT_FORMAT_VERSION,
      profile: { workspace: 'local', folderName: 'Facu' },
      academicContext: { curriculumId: 'plan' },
      subjectStates: [{ curriculumSubjectId: 'alg', status: 'passed', grade: 8 }],
      manualSubjects: [],
      items,
      resources: [],
    })
    expect(Number.isNaN(Date.parse(data.exportedAt))).toBe(false)
  })

  it('takes the study plan along, and never the keys', async () => {
    saveProviderKey('groq', { apiKey: 'gsk_secreta', model: 'm', name: 'M', low: false })
    const study = { lessons: [{ id: 'l1' }] }
    const local = {
      ...backend(),
      study: { get: async () => study },
    } as unknown as CampusBackend
    const { result } = renderHook(() => useDataExport(), { wrapper: wrap(local) })
    await act(() => result.current.downloadAll({ workspace: 'local', folderName: 'Facu' }))
    const content = download.file.mock.calls[0]![1] as string
    expect(JSON.parse(content)).toMatchObject({ study })
    expect(content).not.toContain('gsk_secreta')
    localStorage.clear()
  })

  it('an account takes its notes and what it uploaded, as files', async () => {
    const files = memoryVaultAccess()
    await files.writeNote('Álgebra/Clase 1.md', '# Ñandú', null)
    await files.addFile('foto.png', new Blob([new Uint8Array(5)], { type: 'image/png' }))
    const upload = (id: string) =>
      ({
        id,
        kind: 'file',
        title: 'Apunte',
        storagePath: `ana/${id}/apunte.pdf`,
        createdAt: '2026-12-01T10:00:00.000Z',
      }) as Resource
    const cloud = {
      ...backend(),
      resources: {
        list: async () => [upload('r1'), upload('r2')],
        files: { openUrl: async (r: Resource) => `https://files.test/${r.id}` },
      },
    } as unknown as CampusBackend
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('%PDF', { status: 200 })),
    )
    const { result } = renderHook(() => useDataExport(), { wrapper: wrap(cloud, files) })
    await act(() => result.current.downloadAll({ workspace: 'cloud', email: null }))
    vi.unstubAllGlobals()

    expect(result.current.error).toBeNull()
    const [name, content] = download.file.mock.calls[0] as [string, Blob]
    expect(name).toMatch(/^campus-mis-datos-\d{4}-\d{2}-\d{2}\.zip$/)
    const inside = await content.text()
    for (const path of [
      'campus-datos.json',
      'Notas/Álgebra/Clase 1.md',
      'Notas/foto.png',
      'Material/apunte.pdf',
      'Material/apunte 2.pdf',
    ])
      expect(inside).toContain(path)
    expect(inside).toContain('# Ñandú')
  })

  it('half a notebook is not handed over as the whole of it', async () => {
    const files = memoryVaultAccess()
    await files.writeNote('a.md', 'a', null)
    files.readFile = () => Promise.reject(new Error('sin red'))
    const { result } = renderHook(() => useDataExport(), { wrapper: wrap(backend(), files) })
    await act(() => result.current.downloadAll({ workspace: 'cloud', email: null }))
    expect(download.file).not.toHaveBeenCalled()
    expect(result.current.error).toMatch(/No pudimos preparar el archivo/)
  })

  it('says so, in Spanish, when the data cannot be read', async () => {
    const { result } = renderHook(() => useDataExport(), {
      wrapper: wrap(backend({ failItems: true })),
    })

    await act(() => result.current.downloadAll({ workspace: 'cloud', email: null }))

    expect(download.file).not.toHaveBeenCalled()
    expect(result.current.error).toMatch(/No pudimos preparar el archivo/)
    expect(result.current.pending).toBeNull()
  })
})

describe('Mis fechas (.ics)', () => {
  it('exports every dated item and leaves the undated out', async () => {
    const { result } = renderHook(() => useDataExport(), { wrapper: wrap(backend()) })

    await act(() => result.current.downloadCalendar(() => 'Álgebra'))

    const [name, content] = download.file.mock.calls[0] as [string, string]
    expect(name).toMatch(/^campus-mis-fechas-\d{4}-\d{2}-\d{2}\.ics$/)
    expect(content.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(content).toContain('SUMMARY:Parcial · Álgebra · 18/11')
  })
})
