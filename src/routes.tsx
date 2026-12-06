import type { RouteObject } from 'react-router'
import { RootLayout } from './components/layout/RootLayout'
import { NotFound } from './pages/NotFound'
import { RouteError } from './pages/RouteError'
import { Home } from './pages/Home'
import { Marketplace } from './pages/Marketplace'
import { ProductDetails } from './pages/ProductDetails'

/**
 * Route tree shared by the browser router and tests.
 * Remaining routes (/auth/*, …) are added with their pages.
 */
export const routes: RouteObject[] = [
  {
    path: '/',
    element: <RootLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Home /> },
      { path: 'marketplace', element: <Marketplace /> },
      { path: 'product/:id', element: <ProductDetails /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]
