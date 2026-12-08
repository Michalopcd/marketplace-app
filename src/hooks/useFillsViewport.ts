import { useMatches } from 'react-router'

/** Data a route may set in its `handle` for the app shell (RootLayout). */
export interface AppRouteHandle {
  /** On small screens the page's section fills the screen below the header (auth pages). */
  fillViewport?: boolean
}

function isAppRouteHandle(handle: unknown): handle is AppRouteHandle {
  return typeof handle === 'object' && handle !== null
}

/** True when the current route asks the layout to fill the screen below the header. */
export function useFillsViewport(): boolean {
  return useMatches().some(({ handle }) => isAppRouteHandle(handle) && handle.fillViewport === true)
}
