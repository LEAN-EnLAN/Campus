import { createFileRoute, Link } from '@tanstack/react-router'
import { ExternalLink, FileText, Link2, Paperclip, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'

import { EmptyState, ErrorState, LoadingRows } from '@/components/empty-state'
import { PageHeader, SectionHeading } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { askToConfirm } from '@/components/ui/confirm'
import { SearchField } from '@/components/ui/field'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { useAcademicPlan } from '@/features/academic/queries'
import { AddResourceDialog } from '@/features/courses/add-resource-dialog'
import { MaterialFileLink } from '@/features/courses/material-file-link'
import { useCanUploadMaterialFiles } from '@/features/courses/use-material-files'
import { useCreateResource, useDeleteResource, useResources } from '@/features/items/queries'
import { normalize } from '@/domain/search'
import type { Resource } from '@/domain/types'

export const Route = createFileRoute('/_app/library')({
  component: LibraryScreen,
})

type Kind = 'all' | Resource['kind']

const KINDS: { value: Kind; label: string }[] = [
  { value: 'all', label: 'Todo' },
  { value: 'link', label: 'Links' },
  { value: 'note', label: 'Notas' },
  { value: 'file', label: 'Archivos' },
]

const ICONS = { link: Link2, note: FileText, file: Paperclip }

/**
 * CAP-RESOURCE-001 — links, notes and (where the backend keeps files) uploads.
 * Adding goes through the same dialog as a subject's page, plus a subject choice.
 */
function LibraryScreen() {
  const canUploadFiles = useCanUploadMaterialFiles()
  const plan = useAcademicPlan()
  const resourcesQuery = useResources()
  const createResource = useCreateResource()
  const deleteResource = useDeleteResource()

  const [dialogOpen, setDialogOpen] = useState(false)
  // Kept between openings: consecutive material usually goes to the same subject.
  const [subjectId, setSubjectId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [filterKind, setFilterKind] = useState<Kind>('all')
  const [filterSubject, setFilterSubject] = useState('all')

  const resources = resourcesQuery.data ?? []
  // Nothing saved: one sentence and one button, not filters over an empty list.
  const empty = !resourcesQuery.isLoading && !resourcesQuery.error && resources.length === 0
  const filtered = useMemo(
    () =>
      resources.filter(
        (resource) =>
          (filterKind === 'all' || resource.kind === filterKind) &&
          (filterSubject === 'all' || (resource.curriculumSubjectId ?? '') === filterSubject) &&
          [resource.title, resource.body ?? '', resource.url ?? ''].some((value) =>
            normalize(value).includes(normalize(search)),
          ),
      ),
    [resources, filterKind, filterSubject, search],
  )

  const grouped = useMemo(() => {
    const map = new Map<string, typeof resources>()
    for (const resource of filtered) {
      const key = resource.curriculumSubjectId ?? ''
      const bucket = map.get(key)
      if (bucket) bucket.push(resource)
      else map.set(key, [resource])
    }
    return [...map.entries()].map(([id, list]) => ({
      id,
      name: id ? (plan.subjectById.get(id)?.name ?? 'Materia desconocida') : 'Sin materia',
      list,
    }))
  }, [filtered, plan.subjectById])

  function openDialog() {
    createResource.reset()
    setDialogOpen(true)
  }

  async function remove(resource: Resource) {
    const sure = await askToConfirm({
      title: `¿Borrar «${resource.title}»?`,
      body: 'No se puede recuperar.',
      confirm: 'Borrar',
    })
    if (sure) deleteResource.mutate(resource.id)
  }

  return (
    <div className="blue-screen">
      <PageHeader
        title="Material"
        actions={
          empty ? undefined : (
            <Button variant="primary" onClick={openDialog}>
              <Plus aria-hidden="true" className="size-4" />
              Agregar material
            </Button>
          )
        }
      />
      <AddResourceDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onSave={(resource) =>
          createResource.mutateAsync({ ...resource, curriculumSubjectId: subjectId })
        }
        canUploadFiles={canUploadFiles}
        saving={createResource.isPending}
        error={createResource.error}
        subjectChoice={{ subjects: plan.views, value: subjectId, onChange: setSubjectId }}
      />

      <section className="grid min-w-0 gap-5" aria-label="Material guardado">
        {resources.length > 0 ? (
          <div className="flex flex-wrap items-stretch gap-3">
            <SearchField
              label="Buscar material"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar material…"
            />
            <SegmentedControl
              label="Tipo"
              options={KINDS.filter(
                ({ value }) => value !== 'file' || resources.some((r) => r.kind === 'file'),
              )}
              value={filterKind}
              onChange={setFilterKind}
            />
            <select
              aria-label="Materia"
              className="sm:w-52"
              value={filterSubject}
              onChange={(event) => setFilterSubject(event.target.value)}
            >
              <option value="all">Todas las materias</option>
              <option value="">Sin materia</option>
              {plan.views.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {deleteResource.error ? (
          <p role="alert" aria-live="polite" className="text-danger text-sm font-medium">
            {(deleteResource.error as Error).message}
          </p>
        ) : null}

        {resourcesQuery.error ? (
          <ErrorState
            error={resourcesQuery.error as Error}
            onRetry={() => void resourcesQuery.refetch()}
          />
        ) : null}

        {resourcesQuery.isLoading ? (
          <LoadingRows rows={4} />
        ) : empty ? (
          <EmptyState
            illustration="material-empty"
            title="Todavía no agregaste material"
            action={
              <Button variant="primary" onClick={openDialog}>
                Agregar material
              </Button>
            }
          />
        ) : resourcesQuery.error ? null : filtered.length === 0 ? (
          <EmptyState
            illustration="search-empty"
            title="No hay resultados"
            action={
              <Button
                onClick={() => {
                  setSearch('')
                  setFilterKind('all')
                  setFilterSubject('all')
                }}
              >
                Limpiar filtros
              </Button>
            }
          />
        ) : (
          grouped.map((group) => (
            <section key={group.id || 'none'} className="flex min-w-0 flex-col gap-2">
              <SectionHeading aside={`${group.list.length}`}>
                {group.id ? (
                  <Link
                    to="/courses/$courseId"
                    params={{ courseId: group.id }}
                    className="tap underline-offset-4 hover:underline"
                  >
                    {group.name}
                  </Link>
                ) : (
                  group.name
                )}
              </SectionHeading>

              <ul className="pane pane-rows [--rows-inset:2.75rem]">
                {group.list.map((resource) => (
                  <li
                    key={resource.id}
                    className="group hover:bg-fill focus-within:bg-fill flex min-h-12 min-w-0 items-center gap-3 rounded-(--row-radius) py-1.5 pr-1.5 pl-3.5 transition-colors"
                  >
                    <KindIcon kind={resource.kind} />
                    <span className="min-w-0 flex-1">
                      {resource.kind === 'file' ? (
                        <MaterialFileLink resource={resource} />
                      ) : resource.kind === 'link' && resource.url ? (
                        <a
                          href={resource.url}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="tap text-ink flex items-center gap-1.5 text-sm underline-offset-4 hover:underline"
                        >
                          <span className="truncate">{resource.title}</span>
                          <ExternalLink
                            aria-hidden="true"
                            className="text-ink-faint size-3.5 shrink-0"
                          />
                        </a>
                      ) : (
                        <>
                          <span className="text-ink block text-sm">{resource.title}</span>
                          {resource.body ? (
                            <span className="text-ink-muted mt-0.5 block text-xs whitespace-pre-line">
                              {resource.body}
                            </span>
                          ) : null}
                        </>
                      )}
                    </span>

                    <Button
                      variant="ghost"
                      size="icon"
                      className="reveal hover:text-danger"
                      aria-label={`Borrar ${resource.title}`}
                      disabled={deleteResource.isPending}
                      onClick={() => void remove(resource)}
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </section>
    </div>
  )
}

function KindIcon({ kind }: { kind: Resource['kind'] }) {
  const Icon = ICONS[kind]
  return <Icon aria-hidden="true" className="text-accent-ink size-4 shrink-0" />
}
