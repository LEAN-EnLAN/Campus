import { createFileRoute } from '@tanstack/react-router'

import { TodayScreen } from '@/features/study/today-screen'

export const Route = createFileRoute('/_app/today')({
  // `?pregunta=` is a question typed in the search box, on its way to the composer.
  validateSearch: (search: Record<string, unknown>): { pregunta?: string } =>
    typeof search.pregunta === 'string' ? { pregunta: search.pregunta } : {},
  component: Today,
})

function Today() {
  const { pregunta } = Route.useSearch()
  return <TodayScreen key={pregunta} question={pregunta} />
}
