import { useEffect, useRef } from 'react'
import { isRouteErrorResponse, Link, useLocation, useNavigate, useRouteError } from 'react-router'
import { Button } from '../components/ui/Button'
import { isChunkLoadError } from '../utils/chunkLoadError'
import { ROUTE_ERROR_CONTENT } from './routeErrorContent'

interface RouteErrorProps {
  /**
   * Shown inside RootLayout's <main> for errors of a single page (Issue #76),
   * so the header and footer stay. Without it the view is the whole page,
   * for errors in the layout itself.
   */
  inLayout?: boolean
}

/**
 * Fallback for errors thrown while loading or rendering a route: React Router's
 * error boundary (replaces its default screen). "Spróbuj ponownie" navigates to
 * the same address, which clears the error and renders the page again; a page
 * whose code failed to download is reloaded instead.
 */
export function RouteError({ inLayout = false }: RouteErrorProps) {
  const error = useRouteError()
  const status = isRouteErrorResponse(error) ? error.status : null
  const location = useLocation()
  const navigate = useNavigate()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const Wrapper = inLayout ? 'section' : 'main'

  // Focus moves to the heading, so keyboard and screen reader users learn the
  // page failed instead of staying on the link they clicked.
  useEffect(() => {
    if (inLayout) headingRef.current?.focus()
  }, [inLayout])

  function retry() {
    // A failed page download is cached by the browser: only a reload retries it.
    if (isChunkLoadError(error)) {
      window.location.reload()
      return
    }
    void navigate(
      { pathname: location.pathname, search: location.search, hash: location.hash },
      { replace: true, state: location.state },
    )
  }

  return (
    <Wrapper
      id={inLayout ? undefined : 'main-content'}
      className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-24 text-center"
    >
      {status !== null && (
        <p className="text-sm font-semibold text-muted">{ROUTE_ERROR_CONTENT.status(status)}</p>
      )}
      <h1 ref={headingRef} tabIndex={-1} className="font-display text-3xl focus:outline-none">
        {ROUTE_ERROR_CONTENT.title}
      </h1>
      <p className="text-base text-muted">{ROUTE_ERROR_CONTENT.message}</p>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
        <Button variant="secondary" onClick={retry}>
          {ROUTE_ERROR_CONTENT.retry}
        </Button>
        <Link
          to="/"
          className="inline-flex min-h-11 items-center rounded-md px-4 font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {ROUTE_ERROR_CONTENT.home}
        </Link>
      </div>
    </Wrapper>
  )
}
