import { createFileRoute } from '@tanstack/react-router'

import { isLearnMode, LearnScreen, type LearnMode } from '@/features/learn/learn-screen'

export const Route = createFileRoute('/_app/aprender')({
  // `?materia=` opens it on that subject, from its own page.
  validateSearch: (
    search: Record<string, unknown>,
  ): { materia?: string; modo?: LearnMode } => ({
    ...(typeof search.materia === 'string' ? { materia: search.materia } : {}),
    ...(isLearnMode(search.modo) ? { modo: search.modo } : {}),
  }),
  component: Learn,
})

function Learn() {
  const { materia, modo } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <LearnScreen
      key={materia}
      subjectId={materia}
      mode={modo}
      onMode={(next) =>
        void navigate({
          search: (now) => ({ ...now, modo: next === 'clase' ? undefined : next }),
          replace: true,
          resetScroll: false,
        })
      }
    />
  )
}
