import type { RouteObject } from 'react-router'
import { ProtectedRoute } from './components/auth/ProtectedRoute'
import { RootLayout } from './components/layout/RootLayout'
import { PageLoader } from './components/ui/PageLoader'
import type { AppRouteHandle } from './hooks/useFillsViewport'
import { NotFound } from './pages/NotFound'
import { RouteError } from './pages/RouteError'
import { Home } from './pages/Home'
import { Marketplace } from './pages/Marketplace'
import { ProductDetails } from './pages/ProductDetails'
import { Profile } from './pages/Profile'

export const PAGE_LOADING_LABEL = 'Ładowanie strony…'

/** Auth sections fill the screen below the header on phones and tablets. */
const AUTH_ROUTE_HANDLE: AppRouteHandle = { fillViewport: true }

/**
 * The pages rendered inside RootLayout.
 * Pages that need a signed-in user are children of ProtectedRoute (Issue #25);
 * /listing/create (Issue #39) and /favorites (Issue #59) are loaded on demand.
 *
 * LOGIN and REGISTER are loaded on demand: their forms bring Zod and React Hook
 * Form, which the rest of the app does not need. A first visit straight to such a
 * URL shows `hydrateFallbackElement` inside the layout until the code arrives; a
 * client-side visit keeps the current page and RootLayout marks it as loading.
 * A chunk that fails to load is handled by RouteError. The function form of `lazy`
 * is used because React Router mutates a `lazy` object in place once it has loaded,
 * which would leak between routers sharing this tree (e.g. in tests).
 */
const pageRoutes: RouteObject[] = [
  { index: true, element: <Home /> },
  { path: 'marketplace', element: <Marketplace /> },
  { path: 'product/:id', element: <ProductDetails /> },
  {
    path: 'auth/login',
    lazy: async () => ({ Component: (await import('./pages/Login')).Login }),
    hydrateFallbackElement: <PageLoader label={PAGE_LOADING_LABEL} />,
    handle: AUTH_ROUTE_HANDLE,
  },
  {
    path: 'auth/register',
    lazy: async () => ({ Component: (await import('./pages/Register')).Register }),
    hydrateFallbackElement: <PageLoader label={PAGE_LOADING_LABEL} />,
    handle: AUTH_ROUTE_HANDLE,
  },
  {
    element: <ProtectedRoute />,
    children: [
      { path: 'profile', element: <Profile /> },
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
