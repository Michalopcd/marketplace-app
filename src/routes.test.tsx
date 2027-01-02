// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { createMemoryRouter, data, Link, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from './data/mockListings'
import { setupStore } from './redux/store'
import { routes } from './routes'
import { login, logout, register, subscribeToAuthChanges } from './services/authService'
import {
  subscribeToFirstListings,
  subscribeToListing,
  subscribeToListingsByIds,
  type FirstListings,
  type ListingSnapshot,
} from './services/listingsService'
import type { AuthUser } from './types/auth'

// RootLayout listens to the Firebase session (Issue #23); keep these tests off Firebase.
vi.mock('./services/authService', () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  // Reports "signed out" at once, so pages behind GuestOnly render (Issue #24).
  subscribeToAuthChanges: vi.fn((callback: (user: AuthUser | null) => void) => {
    callback(null)
    return () => {}
  }),
}))

// HOME, MARKETPLACE and PRODUCT DETAILS listen to their listings (Issue #84): the sample
// ones (test fixtures only – D3) come at once, so these tests stay off Firestore.
vi.mock('./services/listingsService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./services/listingsService')>()),
  subscribeToListingsByIds: vi.fn(() => () => {}),
  subscribeToFirstListings: vi.fn((_filters: unknown, count: number, next: (page: FirstListings) => void) => {
    next({ listings: structuredClone(mockListings.filter((l) => !l.isSold).slice(0, count)), readIds: [], cursor: null, fromCache: false })
    return () => {}
  }),
  subscribeToListing: vi.fn((id: string, next: (snapshot: ListingSnapshot) => void) => {
    next({ listing: structuredClone(mockListings.find((l) => l.id === id) ?? null), fromCache: false })
    return () => {}
  }),
}))

/** The pages: children of the layout's page error boundary (Issue #76). */
const PAGE_ROUTES = routes[0].children?.[0]?.children ?? []

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <Provider store={setupStore()}>
      <RouterProvider router={router} />
    </Provider>,
  )
  return router
}

afterEach(() => {
  vi.restoreAllMocks()
})

/** The real root route (layout + RouteError) with one child that fails as given. */
function renderFailingRoute(fail: () => never) {
  const [{ path, element, errorElement }] = routes
  const router = createMemoryRouter(
    [{ path, element, errorElement, children: [{ path: 'broken', loader: fail }] }],
    { initialEntries: ['/broken'] },
  )
  render(
    <Provider store={setupStore()}>
      <RouterProvider router={router} />
    </Provider>,
  )
}

describe('RouteError', () => {
  it('shows the HTTP status for error responses', async () => {
    renderFailingRoute(() => {
      throw data('Missing', { status: 404 })
    })

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Coś poszło nie tak' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Błąd 404')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Wróć na stronę główną' })).toHaveAttribute(
      'href',
      '/',
    )
  })

  it('shows a generic message without a status for unexpected errors', async () => {
    // React Router logs caught errors to the console; keep the test output clean.
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderFailingRoute(() => {
      throw new Error('boom')
    })

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Coś poszło nie tak' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/^Błąd \d+/)).not.toBeInTheDocument()
    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Spróbuj ponownie' })).toBeInTheDocument()
  })
})

describe('page error boundary', () => {
  /** The real route tree with a page that throws while rendering until `fixed` is set. */
  function renderBrokenPage(state: { fixed: boolean }) {
    function Broken() {
      if (!state.fixed) throw new Error('render failed')
      return <h1>Strona naprawiona</h1>
    }
    const [root] = routes
    const [pages] = root.children ?? []
    const router = createMemoryRouter(
      [
        {
          path: root.path,
          element: root.element,
          errorElement: root.errorElement,
          children: [
            {
              errorElement: pages.errorElement,
              children: [...(pages.children ?? []), { path: 'broken', Component: Broken }],
            },
          ],
        },
      ],
      { initialEntries: ['/broken'] },
    )
    render(
      <Provider store={setupStore()}>
        <RouterProvider router={router} />
      </Provider>,
    )
    return router
  }

  it('keeps the header and footer when a page fails to render', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderBrokenPage({ fixed: false })

    const heading = await screen.findByRole('heading', { level: 1, name: 'Coś poszło nie tak' })
    expect(within(screen.getByRole('main')).getByRole('heading', { level: 1 })).toBe(heading)
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()
    expect(screen.getAllByRole('main')).toHaveLength(1)
  })

  it('moves focus to the error heading so it is announced', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderBrokenPage({ fixed: false })

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Coś poszło nie tak' }),
    ).toHaveFocus()
  })

  it('renders the page again after "Spróbuj ponownie"', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const state = { fixed: false }
    renderBrokenPage(state)

    await screen.findByRole('heading', { level: 1, name: 'Coś poszło nie tak' })
    state.fixed = true
    fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Strona naprawiona' }),
    ).toBeInTheDocument()
  })

  it('clears the error when the user navigates elsewhere', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = renderBrokenPage({ fixed: false })

    await screen.findByRole('heading', { level: 1, name: 'Coś poszło nie tak' })
    await act(() => router.navigate('/'))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Daj rzeczom drugie życie' }),
    ).toBeInTheDocument()
  })
})

describe('routes', () => {
  it('starts the Firebase session listener in the layout', () => {
    vi.mocked(subscribeToAuthChanges).mockClear()
    renderAt('/')

    expect(subscribeToAuthChanges).toHaveBeenCalledTimes(1)
  })

  it('never downloads the whole collection on HOME, MARKETPLACE and PRODUCT DETAILS (Issue #84)', async () => {
    vi.mocked(subscribeToFirstListings).mockClear()
    vi.mocked(subscribeToListing).mockClear()
    const router = renderAt('/')

    await act(() => router.navigate('/marketplace'))
    await act(() => router.navigate('/product/listing-1'))

    expect(vi.mocked(subscribeToFirstListings).mock.calls.map(([, count]) => count)).toEqual([4, 21])
    expect(vi.mocked(subscribeToListing).mock.calls.map(([id]) => id)).toEqual(['listing-1'])
    expect(subscribeToListingsByIds).not.toHaveBeenCalled()
  })

  it('opens no listings listener on pages without listings', async () => {
    vi.mocked(subscribeToFirstListings).mockClear()
    renderAt('/auth/login')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Zaloguj się' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(subscribeToFirstListings).not.toHaveBeenCalled()
    expect(subscribeToListingsByIds).not.toHaveBeenCalled()
  })

  it('renders the HOME page inside the main landmark', () => {
    renderAt('/')

    expect(
      within(screen.getByRole('main')).getByRole('heading', {
        level: 1,
        name: 'Daj rzeczom drugie życie',
      }),
    ).toBeInTheDocument()
  })

  it('wraps pages in header, main and footer landmarks with a skip link first', () => {
    renderAt('/')

    const skipLink = screen.getByRole('link', { name: 'Przejdź do treści' })
    expect(skipLink).toHaveAttribute('href', '#main-content')
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content')
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()

    // The skip link must be the first focusable element on the page.
    const firstLink = document.querySelector('a, button')
    expect(firstLink).toBe(skipLink)
  })

  it('renders the MARKETPLACE page and marks "Wszystkie produkty" as current', async () => {
    renderAt('/marketplace')

    expect(
      await within(screen.getByRole('main')).findByRole('heading', {
        level: 1,
        name: 'Wszystkie produkty',
      }),
    ).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Kategorie' })
    expect(within(nav).getByRole('link', { name: 'Wszystkie produkty' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('opens a category link from the navigation with its heading and current link', async () => {
    renderAt('/marketplace?category=electronics')

    expect(
      await within(screen.getByRole('main')).findByRole('heading', { level: 1, name: 'Elektronika' }),
    ).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Kategorie' })
    expect(within(nav).getByRole('link', { name: 'Elektronika' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(nav).getByRole('link', { name: 'Wszystkie produkty' })).not.toHaveAttribute(
      'aria-current',
    )
  })

  it('renders PRODUCT DETAILS on /product/:id', async () => {
    renderAt('/product/listing-1')

    expect(
      await within(screen.getByRole('main')).findByRole('heading', {
        level: 1,
        name: 'Wełniany płaszcz oversize',
      }),
    ).toBeInTheDocument()
  })

  it('opens PRODUCT DETAILS from a MARKETPLACE card and goes back to the same results', async () => {
    renderAt('/marketplace?category=electronics')

    fireEvent.click(await screen.findByRole('link', { name: 'Aparat analogowy 35 mm' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Aparat analogowy 35 mm' }),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: 'Wróć do wyników' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Elektronika' }),
    ).toBeInTheDocument()
  })

  it('renders NotFound for unknown paths with a link back home', () => {
    renderAt('/this/does/not/exist')

    expect(
      screen.getByRole('heading', { level: 1, name: 'Nie znaleziono strony' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Wróć na stronę główną' }),
    ).toHaveAttribute('href', '/')
  })
})

describe('auth routes (Issue #24)', () => {
  it('loads LOGIN and REGISTER on demand, outside the main bundle', () => {
    const children = PAGE_ROUTES
    for (const path of ['auth/login', 'auth/register']) {
      const route = children.find((child) => child.path === path)
      expect(route?.lazy).toBeDefined()
      expect(route?.element).toBeUndefined()
    }
  })

  it('shows a loading state inside the layout while the page code loads', async () => {
    renderAt('/auth/login')

    expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent('Ładowanie strony…')
    expect(screen.getByRole('banner')).toBeInTheDocument()
    // First (cold) import of the LOGIN chunk in this file: allow for a busy test run.
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Zaloguj się' }, { timeout: 5000 }),
    ).toBeInTheDocument()
  })

  it('renders LOGIN on /auth/login', async () => {
    renderAt('/auth/login')

    expect(await screen.findByRole('heading', { level: 1, name: 'Zaloguj się' })).toBeInTheDocument()
    expect(screen.getByLabelText('E-mail')).toBeInTheDocument()
  })

  it('renders REGISTER on /auth/register and links back to LOGIN', async () => {
    renderAt('/auth/register')

    expect(await screen.findByRole('heading', { level: 1, name: 'Załóż konto' })).toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: 'Zaloguj się' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Zaloguj się' })).toBeInTheDocument()
  })

  it.each([
    ['/auth/login', 'Zaloguj się'],
    ['/auth/register', 'Załóż konto'],
  ])('lets the %s section fill the screen below the header on small screens', async (path, heading) => {
    renderAt(path)

    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveAttribute('data-fill-viewport')
  })

  it('keeps the natural page height on other pages', () => {
    renderAt('/')

    expect(screen.getByRole('main')).not.toHaveAttribute('data-fill-viewport')
  })

  it('sends a signed-in user from /auth/login to the home page', async () => {
    const anna: AuthUser = { uid: 'uid-1', email: 'anna@example.com', displayName: 'Anna' }
    vi.mocked(subscribeToAuthChanges).mockImplementationOnce((callback) => {
      callback(anna)
      return () => {}
    })
    renderAt('/auth/login')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Daj rzeczom drugie życie' }),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument()
  })
})

describe('account routes (Issue #25)', () => {
  const anna: AuthUser = { uid: 'uid-1', email: 'anna@example.com', displayName: 'Anna' }

  /** Firebase reports a restored session as soon as the listener starts. */
  function restoreSession(user: AuthUser) {
    vi.mocked(subscribeToAuthChanges).mockImplementationOnce((callback) => {
      callback(user)
      return () => {}
    })
  }

  async function submitForm() {
    await act(async () => {
      fireEvent.submit(screen.getByRole('form'))
    })
  }

  it('sends a guest from /profile to LOGIN and back to /profile after signing in', async () => {
    vi.mocked(login).mockResolvedValue(anna)
    const router = renderAt('/profile')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Zaloguj się' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/auth/login')

    fireEvent.input(screen.getByLabelText('E-mail'), { target: { value: 'anna@example.com' } })
    fireEvent.input(screen.getByLabelText('Hasło'), { target: { value: 'Secret123!' } })
    await submitForm()

    expect(await screen.findByRole('heading', { level: 1, name: 'Mój profil' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/profile')
  })

  it('keeps a restored session on /profile without visiting LOGIN', async () => {
    restoreSession(anna)
    const router = renderAt('/profile')

    expect(await screen.findByRole('heading', { level: 1, name: 'Mój profil' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/profile')
    expect(router.state.historyAction).toBe('POP')
  })

  it('shows the name on /profile right after registration, without a reload', async () => {
    vi.mocked(register).mockResolvedValue({ user: anna, displayNameError: null, firestoreError: null })
    renderAt('/auth/register')

    await screen.findByRole('heading', { level: 1, name: 'Załóż konto' })
    fireEvent.input(screen.getByLabelText('Imię'), { target: { value: 'Anna' } })
    fireEvent.input(screen.getByLabelText('E-mail'), { target: { value: 'anna@example.com' } })
    fireEvent.input(screen.getByLabelText('Hasło'), { target: { value: 'Secret123!' } })
    fireEvent.input(screen.getByLabelText('Powtórz hasło'), { target: { value: 'Secret123!' } })
    await submitForm()

    // The header shows the new name at once (Issue #57: the profile card reads Firestore).
    expect(await screen.findByRole('link', { name: 'Mój profil: Anna' })).toBeInTheDocument()
  })

  it('logs out from /profile to the home page, never through LOGIN', async () => {
    restoreSession(anna)
    vi.mocked(logout).mockResolvedValue()
    const router = renderAt('/profile')
    await screen.findByRole('heading', { level: 1, name: 'Mój profil' })
    const visited: string[] = []
    router.subscribe((state) => visited.push(state.location.pathname))

    fireEvent.click(screen.getByRole('button', { name: 'Menu konta: Anna' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Wyloguj się' }))
    })

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Daj rzeczom drugie życie' }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
    expect(visited).not.toContain('/auth/login')
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Zaloguj się' })).toBeInTheDocument()
  })
})

describe('create listing route (Issue #39)', () => {
  const anna: AuthUser = { uid: 'uid-1', email: 'anna@example.com', displayName: 'Anna' }

  function restoreSession(user: AuthUser) {
    vi.mocked(subscribeToAuthChanges).mockImplementationOnce((callback) => {
      callback(user)
      return () => {}
    })
  }

  it('loads /listing/create on demand, outside the main bundle', () => {
    const protectedRoute = (PAGE_ROUTES).find(
      (child) => !child.path && child.children,
    )
    const createRoute = protectedRoute?.children?.find(
      (child) => child.path === 'listing/create',
    )
    expect(createRoute?.lazy).toBeDefined()
    expect(createRoute?.element).toBeUndefined()
  })

  it('loads /profile/edit on demand, outside the main bundle (Issue #57)', () => {
    const protectedRoute = (PAGE_ROUTES).find((child) => !child.path && child.children)
    const editRoute = protectedRoute?.children?.find((child) => child.path === 'profile/edit')
    expect(editRoute?.lazy).toBeDefined()
    expect(editRoute?.element).toBeUndefined()
  })

  it('sends a guest from /profile/edit to LOGIN', async () => {
    const router = renderAt('/profile/edit')

    expect(await screen.findByRole('heading', { level: 1, name: 'Zaloguj się' }, { timeout: 5000 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/auth/login')
  })

  it('sends a guest from /listing/create to LOGIN', async () => {
    const router = renderAt('/listing/create')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Zaloguj się' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/auth/login')
  })

  // Vitest runs without the Firestore emulator, so the lazy page renders its
  // "unavailable" notice; the form itself is covered in CreateListing.test.tsx.
  it('keeps a restored session on /listing/create and renders the lazy page', async () => {
    restoreSession(anna)
    const router = renderAt('/listing/create')

    expect(
      await screen.findByText('Dodawanie ogłoszeń jest teraz niedostępne', {}, { timeout: 4000 }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/listing/create')
    expect(router.state.historyAction).toBe('POP')
  })

  it('redirects guest to login and returns to /listing/create after signing in', async () => {
    vi.mocked(login).mockResolvedValue(anna)
    const router = renderAt('/listing/create')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Zaloguj się' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/auth/login')

    fireEvent.input(screen.getByLabelText('E-mail'), { target: { value: 'anna@example.com' } })
    fireEvent.input(screen.getByLabelText('Hasło'), { target: { value: 'Secret123!' } })
    await act(async () => {
      fireEvent.submit(screen.getByRole('form'))
    })

    await waitFor(
      () => {
        expect(router.state.location.pathname).toBe('/listing/create')
      },
      { timeout: 5000 },
    )
  })
})

describe('favorites route (Issue #59)', () => {
  it('loads /favorites on demand, behind ProtectedRoute', () => {
    const protectedRoute = (PAGE_ROUTES).find((child) => !child.path && child.children)
    const favoritesRoute = protectedRoute?.children?.find((child) => child.path === 'favorites')
    expect(favoritesRoute?.lazy).toBeDefined()
    expect(favoritesRoute?.element).toBeUndefined()
  })

  it('sends a guest from /favorites to LOGIN', async () => {
    const router = renderAt('/favorites')

    expect(await screen.findByRole('heading', { level: 1, name: 'Zaloguj się' }, { timeout: 5000 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/auth/login')
  })
})

describe('edit listing route (Issue #40)', () => {
  const anna: AuthUser = { uid: 'uid-1', email: 'anna@example.com', displayName: 'Anna' }

  function restoreSession(user: AuthUser) {
    vi.mocked(subscribeToAuthChanges).mockImplementationOnce((callback) => {
      callback(user)
      return () => {}
    })
  }

  it('loads /listing/:id/edit on demand, behind ProtectedRoute', () => {
    const protectedRoute = (PAGE_ROUTES).find(
      (child) => !child.path && child.children,
    )
    const editRoute = protectedRoute?.children?.find(
      (child) => child.path === 'listing/:id/edit',
    )
    expect(editRoute?.lazy).toBeDefined()
    expect(editRoute?.element).toBeUndefined()
  })

  it('sends a guest to LOGIN and back to the edit page after signing in', async () => {
    vi.mocked(login).mockResolvedValue(anna)
    const router = renderAt('/listing/listing-1/edit')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Zaloguj się' }, { timeout: 5000 }),
    ).toBeInTheDocument()

    fireEvent.input(screen.getByLabelText('E-mail'), { target: { value: 'anna@example.com' } })
    fireEvent.input(screen.getByLabelText('Hasło'), { target: { value: 'Secret123!' } })
    await act(async () => {
      fireEvent.submit(screen.getByRole('form'))
    })

    await waitFor(
      () => expect(router.state.location.pathname).toBe('/listing/listing-1/edit'),
      { timeout: 5000 },
    )
  })

  // Someone else's listing: the signed-in user is not its owner.
  it('shows "Nie znaleziono" to a user who does not own the listing', async () => {
    restoreSession(anna)
    const router = renderAt('/listing/listing-1/edit')

    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Nie znaleziono ogłoszenia' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Tytuł')).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/listing/listing-1/edit')
  })
})

describe('page loading state', () => {
  it('marks the page as busy while a lazy page loads after a link click', async () => {
    const [{ path, element, errorElement }] = routes
    const router = createMemoryRouter(
      [
        {
          path,
          element,
          errorElement,
          children: [
            { index: true, element: <Link to="/slow">Wolna strona</Link> },
            // Never resolves, so the loading state stays visible.
            { path: 'slow', lazy: () => new Promise<never>(() => {}) },
          ],
        },
      ],
      { initialEntries: ['/'] },
    )
    render(
      <Provider store={setupStore()}>
        <RouterProvider router={router} />
      </Provider>,
    )

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Wolna strona' }))

    expect(await screen.findByRole('progressbar', { name: 'Ładowanie strony' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveAttribute('aria-busy', 'true')
  })
})

describe('pages loaded on demand (Issue #79)', () => {
  it.each(['marketplace', 'product/:id', 'profile'])('%s is not part of the startup code', (path) => {
    const all = (list: typeof routes): typeof routes =>
      list.flatMap((route) => [route, ...all(route.children ?? [])])
    const route = all(routes).find((candidate) => candidate.path === path)

    expect(route?.element).toBeUndefined()
    expect(route?.lazy).toBeTypeOf('function')
    // Shown on a first visit straight to the URL, until the page's code arrives.
    expect(route?.hydrateFallbackElement).toBeDefined()
  })
})
