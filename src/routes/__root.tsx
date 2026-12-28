import { createRootRoute, Outlet } from '@tanstack/react-router'

import { NotFoundScreen } from '@/app/error-screen'
import { Tooltips } from '@/components/ui/tooltips'

export const Route = createRootRoute({
  component: () => (
    <>
      <Outlet />
      <Tooltips />
    </>
  ),
  notFoundComponent: NotFoundScreen,
})
