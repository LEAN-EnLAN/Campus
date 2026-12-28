import { createFileRoute } from '@tanstack/react-router'

import { CourseDetailScreen } from '@/features/courses/course-detail-screen'

export const Route = createFileRoute('/_app/courses/$courseId')({
  component: CourseRoute,
})

function CourseRoute() {
  const { courseId } = Route.useParams()
  // Another materia is another page: nothing open, typed or failed in one follows to the next.
  return <CourseDetailScreen key={courseId} courseId={courseId} />
}
