import { Outlet, useNavigation } from 'react-router'
import { useAuthListener } from '../../hooks/useAuthListener'
import { useFavoritesSync } from '../../hooks/useFavoritesSync'
import { useFillsViewport } from '../../hooks/useFillsViewport'
import { useFocusBelowHeader } from '../../hooks/useFocusBelowHeader'
import { useListingsSubscription } from '../../hooks/useListingsSubscription'
import { cn } from '../../utils/cn'
import { ToastProvider } from '../ui/Toast'
import { SiteFooter } from './SiteFooter'
import { SiteHeader } from './SiteHeader'

const MAIN_CONTENT_ID = 'main-content'

/** App shell: skip link, header, routed page and footer as semantic landmarks. */
export function RootLayout() {
  // One Firebase session listener for the whole app (Issue #23).
  useAuthListener()
  // The listener of all listings; runs only once FAVORITES has been opened (Issue #54, #84).
  useListingsSubscription()
  // Favorites of the signed-in user, cleared on sign-out (Issue #58).
  useFavoritesSync()
  // Focused fields never stay behind the sticky phone header, also in Safari (Issue #83).
  useFocusBelowHeader()
  // True while the router loads the next page's code (lazy LOGIN/REGISTER, Issue #24).
  const isLoadingPage = useNavigation().state === 'loading'
  const fillsViewport = useFillsViewport()

  return (
    // Toasts for results of user actions on every page (Issue #76).
    <ToastProvider>
    {/* Rows: header, main, footer. Every child is placed explicitly, so the optional
        spacer below can overlap the header and main rows. */}
    <div className="grid min-h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr_auto] *:col-start-1 [&>footer]:row-start-3 [&>header]:row-start-1">
      <a
        href={`#${MAIN_CONTENT_ID}`}
        className="sr-only rounded-xs bg-white px-4 py-2.5 text-sm font-semibold shadow-overlay focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
      >
        Przejdź do treści
      </a>
      {isLoadingPage && (
        <div
          role="progressbar"
          aria-label="Ładowanie strony"
          className="fixed inset-x-0 top-0 z-50 h-0.5 animate-pulse bg-forest motion-reduce:animate-none"
        />
      )}
      {fillsViewport && (
        // Spans the header and main rows with a min height of the screen, so on small
        // screens main is at least "screen minus header" tall, whatever the header's
        // height, and the footer starts below the fold. The header stays sticky.
        <div aria-hidden="true" className="row-span-2 row-start-1 min-h-dvh lg:hidden" />
      )}
      <SiteHeader />
      {/* tabIndex lets the skip link move focus into <main> in every browser. */}
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        aria-busy={isLoadingPage || undefined}
        data-fill-viewport={fillsViewport || undefined}
        // In fill mode main is a grid, so the page section stretches to its height.
        className={cn('row-start-2 focus:outline-none', fillsViewport && 'max-lg:grid')}
      >
        <Outlet />
      </main>
      <SiteFooter />
    </div>
    </ToastProvider>
  )
}
