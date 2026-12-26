import type { RouteObject } from 'react-router'
import { ProtectedRoute } from './components/auth/ProtectedRoute'
import { RootLayout } from './components/layout/RootLayout'
import { PageLoader } from './components/ui/PageLoader'
import type { AppRouteHandle } from './hooks/useFillsViewport'
import { NotFound } from './pages/NotFound'
import { RouteError } from './pages/RouteError'
import { Home } from './pages/Home'

export const PAGE_LOADING_LABEL = 'Ładowanie strony…'

/** Auth sections fill the screen below the header on phones and tablets. */
const AUTH_ROUTE_HANDLE: AppRouteHandle = { fillViewport: true }

/**
 * Fetches the PROFILE code while an auth form is open: registration ends on
 * /profile, and that redirect should not wait for a download (Issue #79). A
 * failed fetch is ignored here; RouteError handles it if the page is opened.
 */
function preloadProfile() {
  import('./pages/Profile').catch(() => undefined)
}

/**
 * The pages rendered inside RootLayout.
 * Pages that need a signed-in user are children of ProtectedRoute (Issue #25).
 *
 * Only HOME is part of the startup code; every other page is loaded on demand
 * (Issue #79). LOGIN and REGISTER also bring Zod and React Hook Form, which the
 * rest of the app does not need. A first visit straight to such a URL shows
 * `hydrateFallbackElement` inside the layout until the code arrives; a client-side
 * visit keeps the current page and RootLayout marks it as loading.
 * A chunk that fails to load is handled by RouteError. The function form of `lazy`
 * is used because React Router mutates a `lazy` object in place once it has loaded,
 * which would leak between routers sharing this tree (e.g. in tests).
 */
const pageRoutes: RouteObject[] = [
  { index: true, element: <Home /> },
  {
    path: 'marketplace',
    lazy: async () => ({ Component: (await import('./pages/Marketplace')).Marketplace }),
    hydrateFallbackElement: <PageLoader label={PAGE_LOADING_LABEL} />,
  },
  {
    path: 'product/:id',
    lazy: async () => ({ Component: (await import('./pages/ProductDetails')).ProductDetails }),
    hydrateFallbackElement: <PageLoader label={PAGE_LOADING_LABEL} />,
  },
  {
    path: 'auth/login',
    lazy: async () => {
      preloadProfile()
      return { Component: (await import('./pages/Login')).Login }
    },
    hydrateFallbackElement: <PageLoader label={PAGE_LOADING_LABEL} />,
    handle: AUTH_ROUTE_HANDLE,
  },
  {
    path: 'auth/register',
    lazy: async () => {
      preloadProfile()
      return { Component: (await import('./pages/Register')).Register }
    },
    hydrateFallbackElement: <PageLoader label={PAGE_LOADING_LABEL} />,
    handle: AUTH_ROUTE_HANDLE,
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: 'profile',
        lazy: async () => ({ Component: (await import('./pages/Profile')).Profile }),
        hydrateFallbackElement: <PageLoader label={PAGE_LOADING_LABEL} />,
      },
      {
        path: 'favorites',
        lazy: async () => ({ Component: (await import('./pages/Favorites')).Favorites }),
        hydrateFallbackElement: <PageLoader label={PAGE_LOADING_LABEL} />,
      },
      {
        path: 'profile/edit',
        lazy: async () => ({ Component: (await import('./pages/EditProfile')).EditProfile }),
        hydrateFallbackElement: <PageLoader label={PAGE_LOADING_LABEL} />,
      },
      {
        path: 'listing/create',
        lazy: async () => ({ Component: (await import('./pages/CreateListing')).CreateListing }),
        hydrateFallbackElement: <PageLoader label={PAGE_LOADING_LABEL} />,
      },
      {
        path: 'listing/:id/edit',
        lazy: async () => ({ Component: (await import('./pages/EditListing')).EditListing }),
        hydrateFallbackElement: <PageLoader label={PAGE_LOADING_LABEL} />,
      },
    ],
  },
  { path: '*', element: <NotFound /> },
]

/**
 * Route tree shared by the browser router and tests.
 * Errors of a single page are shown inside the layout, so the header and footer
 * stay (Issue #76); errors of the layout itself use the root's full-page view.
 */
export const routes: RouteObject[] = [
  {
    path: '/',
    element: <RootLayout />,
    errorElement: <RouteError />,
    children: [{ errorElement: <RouteError inLayout />, children: pageRoutes }],
  },
]
