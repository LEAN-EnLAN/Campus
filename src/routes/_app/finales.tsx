import { createFileRoute } from '@tanstack/react-router'

import { FinalsScreen } from '@/features/finals/finals-screen'

export const Route = createFileRoute('/_app/finales')({
  component: FinalsScreen,
})
