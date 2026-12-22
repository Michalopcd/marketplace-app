// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setupStore } from '../redux/store'
import type { AuthUser } from '../types/auth'
import type { Listing } from '../types/listing'
import type { ProfileStatus } from '../redux/slices/authSlice'
import type { ListingFormData, ListingFormProps } from '../components/listing-form/ListingForm'
import type { CreateListingStage } from '../hooks/useCreateListing'
import { CreateListing } from './CreateListing'
import { ToastProvider } from '../components/ui/Toast'
import { LISTING_FORM_CONTENT } from '../components/listing-form/listingFormContent'

vi.mock('../services/authService', () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  subscribeToAuthChanges: vi.fn((callback: (user: AuthUser | null) => void) => {
    callback(null)
    return () => {}
  }),
}))

vi.mock('../services/imageService', () => ({
  processImage: vi.fn(),
}))

let capturedOnSubmit: ((data: ListingFormData) => void | Promise<void>) | null = null

vi.mock('../components/listing-form/ListingForm', () => ({
  ListingForm: (props: ListingFormProps) => {
    capturedOnSubmit = props.onSubmit
    return (
      <div data-testid="listing-form">
        <h1>Dodaj ogłoszenie</h1>
        {props.serverError && <p data-testid="server-error">{props.serverError}</p>}
        {props.isSubmitting && <p data-testid="form-submitting">Submitting…</p>}
        <button
          type="button"
          data-testid="submit-btn"
          disabled={props.isSubmitting}
          onClick={() => {
            if (capturedOnSubmit) {
              capturedOnSubmit({
                values: {
                  title: 'Lampa biurkowa',
                  description: 'Opis wystarczająco długi na walidację formularza',
                  price: 49.99,
                  category: 'home',
                  condition: 'good',
                  subcategory: undefined,
                  size: undefined,
                },
                images: [],
              })
            }
          }}
        >
          Opublikuj ogłoszenie
        </button>
      </div>
    )
  },
}))

vi.mock('../components/listing-form/imageChanges', () => ({
  buildImageChanges: vi.fn(() => ({
    kept: [],
    added: [{ processed: { main: new Blob(), thumb: new Blob(), width: 800, height: 600, mimeType: 'image/webp', extension: 'webp' } }],
    removed: [],
  })),
}))

const mockExecute = vi.fn()
const mockCancel = vi.fn()
const mockReset = vi.fn()
let mockIsLoading = false
let mockStage: CreateListingStage = 'idle'
let mockIsCancelling = false
let mockProgress = 0
let mockError: string | null = null
let mockCancelNotice: { message: string; cleanupFailed: boolean } | null = null
let mockIsAvailable = true

vi.mock('../hooks/useCreateListing', () => ({
  useCreateListing: () => ({
    execute: mockExecute,
    cancel: mockCancel,
    isAvailable: mockIsAvailable,
    isLoading: mockIsLoading,
    // A running publish is in the upload stage unless a test says otherwise.
    stage: mockIsLoading && mockStage === 'idle' ? 'uploading' : mockStage,
    isCancelling: mockIsCancelling,
    progress: mockProgress,
    error: mockError,
    cancelNotice: mockCancelNotice,
    reset: mockReset,
  }),
}))

let mockProfileStatus: ProfileStatus = 'ready'
let mockUser: AuthUser | null = { uid: 'user-1', email: 'test@example.com', displayName: 'Test' }

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({
    user: mockUser,
    status: mockUser ? 'authenticated' : 'unauthenticated',
    profileStatus: mockProfileStatus,
    isAuthenticated: !!mockUser,
    isChecking: false,
    error: null,
    register: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    clearError: vi.fn(),
  }),
}))

vi.mock('../hooks/useUserProfile', () => ({
  useUserProfile: () => ({
    profileStatus: mockProfileStatus,
    retryProfile: vi.fn(),
    needsName: false,
  }),
}))

const LISTING_STUB: Listing = {
  id: 'new-listing-1',
  userId: 'user-1',
  title: 'Lampa biurkowa',
  description: 'Opis wystarczająco długi na walidację',
  price: 49.99,
  category: 'home',
  condition: 'good',
  images: [],
  isSold: false,
  createdAt: '2026-12-14T10:00:00Z',
  updatedAt: '2026-12-14T10:00:00Z',
}

beforeEach(() => {
  mockIsLoading = false
  mockStage = 'idle'
  mockIsCancelling = false
  mockProgress = 0
  mockError = null
  mockCancelNotice = null
  mockIsAvailable = true
  mockProfileStatus = 'ready'
  mockUser = { uid: 'user-1', email: 'test@example.com', displayName: 'Test' }
  capturedOnSubmit = null
  mockExecute.mockReset()
  mockCancel.mockReset()
  mockReset.mockReset()
})

afterEach(() => vi.restoreAllMocks())

function renderCreateListing(initialPath = '/listing/create') {
  const router = createMemoryRouter(
    [
      {
        path: '/listing/create',
        element: <CreateListing />,
      },
      {
        path: '/product/:id',
        element: <div data-testid="product-page">Product page</div>,
      },
      {
        path: '/other',
        element: <div>Other page</div>,
      },
    ],
    { initialEntries: [initialPath] },
  )

  const store = setupStore()

  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>,
  )

  return { router, store }
}

describe('CreateListing', () => {
  describe('rendering and profile states', () => {
    it('renders form when profile is ready', async () => {
      renderCreateListing()

      expect(
        await screen.findByRole('heading', { name: /dodaj ogłoszenie/i }),
      ).toBeInTheDocument()
    })

    it('sets the page title', async () => {
      renderCreateListing()

      await screen.findByRole('heading', { name: /dodaj ogłoszenie/i })
      const titleEl = document.querySelector('title')
      expect(titleEl?.textContent).toContain('Dodaj ogłoszenie')
    })

    it('shows ProfileRepairNotice when profile is missing', async () => {
      mockProfileStatus = 'missing'
      renderCreateListing()

      await waitFor(() => {
        expect(screen.queryByRole('heading', { name: /dodaj ogłoszenie/i })).not.toBeInTheDocument()
      })
    })

    it('shows ProfileRepairNotice when profile has error', async () => {
      mockProfileStatus = 'error'
      renderCreateListing()

      await waitFor(() => {
        expect(screen.queryByRole('heading', { name: /dodaj ogłoszenie/i })).not.toBeInTheDocument()
      })
    })

    it('shows ProfileRepairNotice when profile is repairing', async () => {
      mockProfileStatus = 'repairing'
      renderCreateListing()

      await waitFor(() => {
        expect(screen.queryByRole('heading', { name: /dodaj ogłoszenie/i })).not.toBeInTheDocument()
      })
    })

    it('explains that publishing is unavailable instead of showing the form outside emulator mode', async () => {
      mockIsAvailable = false
      renderCreateListing()

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Dodawanie ogłoszeń jest teraz niedostępne')
      expect(alert).toHaveTextContent('nie jest połączona z bazą ogłoszeń')
      expect(screen.queryByTestId('listing-form')).not.toBeInTheDocument()
      expect(screen.queryByText('Sprawdzanie profilu…')).not.toBeInTheDocument()
      expect(mockExecute).not.toHaveBeenCalled()
    })

    it('shows the unavailable notice even when the profile check reports ready', async () => {
      mockIsAvailable = false
      mockProfileStatus = 'ready'
      renderCreateListing()

      expect(await screen.findByRole('alert')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /opublikuj ogłoszenie/i })).not.toBeInTheDocument()
    })

    it('shows loader when profile is checking', async () => {
      mockProfileStatus = 'checking'
      renderCreateListing()

      await waitFor(() => {
        expect(screen.getByText('Sprawdzanie profilu…')).toBeInTheDocument()
      })
    })

    it('renders nothing when user is null', async () => {
      mockUser = null

      const { container } = render(
        <Provider store={setupStore()}>
          <RouterProvider
            router={createMemoryRouter(
              [{ path: '/', element: <CreateListing /> }],
              { initialEntries: ['/'] },
            )}
          />
        </Provider>,
      )

      await waitFor(() => {
        expect(container.querySelector('[class*="bg-cream"]')).not.toBeInTheDocument()
      })
    })
  })

  describe('progress bar', () => {
    it('shows progressbar with correct ARIA attributes', async () => {
      mockIsLoading = true
      mockProgress = 45
      renderCreateListing()

      const progressbar = await screen.findByRole('progressbar', { name: /postęp publikacji/i })
      expect(progressbar).toHaveAttribute('aria-valuemin', '0')
      expect(progressbar).toHaveAttribute('aria-valuemax', '100')
      expect(progressbar).toHaveAttribute('aria-valuenow', '45')
    })

    it('shows percentage text', async () => {
      mockIsLoading = true
      mockProgress = 72
      renderCreateListing()

      await waitFor(() => {
        expect(screen.getByText('72%')).toBeInTheDocument()
      })
    })

    it('announces progress via live region', async () => {
      mockIsLoading = true
      mockProgress = 50
      renderCreateListing()

      await waitFor(() => {
        const statusElements = screen.getAllByRole('status')
        const progressStatus = statusElements.find((el) =>
          el.textContent?.includes('Publikowanie'),
        )
        expect(progressStatus).toBeDefined()
        expect(progressStatus).toHaveTextContent('Publikowanie: 50%')
      })
    })

    it('hides progressbar when not loading', async () => {
      renderCreateListing()

      await screen.findByRole('heading', { name: /dodaj ogłoszenie/i })
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    })
  })

  describe('cancelling', () => {
    it('offers a cancel button while images upload', async () => {
      mockIsLoading = true
      renderCreateListing()

      const button = await screen.findByRole('button', { name: 'Anuluj publikację' })
      expect(button).toBeEnabled()
      expect(screen.getByText('Przesyłanie zdjęć…')).toBeInTheDocument()

      fireEvent.click(button)
      expect(mockCancel).toHaveBeenCalledOnce()
    })

    it('shows the cancelling state while uploaded files are removed', async () => {
      mockIsLoading = true
      mockIsCancelling = true
      renderCreateListing()

      const button = await screen.findByRole('button', { name: /anulowanie/i })
      expect(button).toBeDisabled()
      expect(button).toHaveAttribute('aria-busy', 'true')
      expect(
        screen.getAllByText('Anulowanie publikacji i usuwanie przesłanych zdjęć…').length,
      ).toBeGreaterThan(0)
    })

    it('cannot cancel once the listing is being saved', async () => {
      mockIsLoading = true
      mockStage = 'saving'
      renderCreateListing()

      expect(await screen.findByRole('button', { name: 'Anuluj publikację' })).toBeDisabled()
      expect(screen.getByText('Zapisywanie ogłoszenia…')).toBeInTheDocument()
      expect(screen.getByText(/nie można go już anulować/)).toBeInTheDocument()
    })

    it('shows no cancel button when nothing is running', async () => {
      renderCreateListing()

      await screen.findByRole('heading', { name: /dodaj ogłoszenie/i })
      expect(screen.queryByRole('button', { name: 'Anuluj publikację' })).not.toBeInTheDocument()
    })

    it('stays on the page with the form after a cancelled publish', async () => {
      mockExecute.mockResolvedValueOnce(null)
      const { router } = renderCreateListing()

      await screen.findByRole('heading', { name: /dodaj ogłoszenie/i })
      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-btn'))
      })

      expect(mockExecute).toHaveBeenCalledOnce()
      expect(router.state.location.pathname).toBe('/listing/create')
      expect(screen.getByTestId('listing-form')).toBeInTheDocument()
    })

    it('shows a neutral cancel notice instead of a save error', async () => {
      mockCancelNotice = { message: 'Publikacja została anulowana.', cleanupFailed: false }
      renderCreateListing()

      const notice = await screen.findByText('Publikacja została anulowana.')
      expect(notice.closest('[role="status"]')).not.toBeNull()
      expect(screen.getByText(/przesłane zdjęcia usunięto/)).toBeInTheDocument()
      expect(screen.queryByTestId('server-error')).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByTestId('listing-form')).toBeInTheDocument()
    })

    it('says so when files could not be removed after cancelling', async () => {
      mockCancelNotice = {
        message: 'Publikacja została anulowana, ale nie udało się usunąć części przesłanych zdjęć.',
        cleanupFailed: true,
      }
      renderCreateListing()

      expect(
        await screen.findByText(/nie udało się usunąć części przesłanych zdjęć/),
      ).toBeInTheDocument()
      expect(screen.queryByText(/przesłane zdjęcia usunięto/)).not.toBeInTheDocument()
    })
  })

  describe('server error', () => {
    it('lets the user publish again after an error', async () => {
      mockError = 'Nie udało się zapisać ogłoszenia.'
      mockExecute.mockResolvedValueOnce(LISTING_STUB)
      const { router } = renderCreateListing()

      await screen.findByTestId('server-error')
      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-btn'))
      })

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/product/new-listing-1')
      })
    })

    it('shows server error from hook', async () => {
      mockError = 'Nie udało się zapisać ogłoszenia.'
      renderCreateListing()

      await waitFor(() => {
        expect(screen.getByTestId('server-error')).toHaveTextContent(
          'Nie udało się zapisać ogłoszenia.',
        )
      })
    })

    it('keeps form visible after error', async () => {
      mockError = 'Błąd zapisu.'
      renderCreateListing()

      await waitFor(() => {
        expect(screen.getByTestId('server-error')).toBeInTheDocument()
        expect(screen.getByTestId('listing-form')).toBeInTheDocument()
        expect(screen.getByTestId('submit-btn')).toBeInTheDocument()
      })
    })
  })

  describe('submit and navigation', () => {
    it('calls execute with mapped input data', async () => {
      mockExecute.mockResolvedValueOnce(LISTING_STUB)
      renderCreateListing()

      await screen.findByRole('heading', { name: /dodaj ogłoszenie/i })

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-btn'))
      })

      await waitFor(() => {
        expect(mockExecute).toHaveBeenCalledOnce()
        const [input, images] = mockExecute.mock.calls[0]
        expect(input.userId).toBe('user-1')
        expect(input.title).toBe('Lampa biurkowa')
        expect(input.category).toBe('home')
        expect(input.condition).toBe('good')
        expect(input.price).toBe(49.99)
        expect(input).not.toHaveProperty('location')
        expect(images).toHaveLength(1)
      })
    })

    it('navigates to product page after successful creation', async () => {
      mockExecute.mockResolvedValueOnce(LISTING_STUB)
      const { router } = renderCreateListing()

      await screen.findByRole('heading', { name: /dodaj ogłoszenie/i })

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-btn'))
      })

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/product/new-listing-1')
      })
    })

    it('announces the published listing in a toast', async () => {
      mockExecute.mockResolvedValueOnce(LISTING_STUB)
      renderCreateListing()

      await screen.findByRole('heading', { name: /dodaj ogłoszenie/i })
      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-btn'))
      })

      expect(
        await screen.findByText(LISTING_FORM_CONTENT.createdToast),
      ).toBeInTheDocument()
      expect(
        screen.getByText(LISTING_FORM_CONTENT.createdToast).closest('[aria-live]'),
      ).toHaveAttribute('aria-live', 'polite')
    })

    it('shows no success toast when publishing is cancelled', async () => {
      mockExecute.mockResolvedValueOnce(null)
      renderCreateListing()

      await screen.findByRole('heading', { name: /dodaj ogłoszenie/i })
      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-btn'))
      })

      expect(screen.queryByText(LISTING_FORM_CONTENT.createdToast)).not.toBeInTheDocument()
    })

    it('passes isSubmitting to form to prevent double submit', async () => {
      mockIsLoading = true
      renderCreateListing()

      await waitFor(() => {
        expect(screen.getByTestId('form-submitting')).toBeInTheDocument()
        expect(screen.getByTestId('submit-btn')).toBeDisabled()
      })
    })

    it('disables submit button while submitting', async () => {
      mockIsLoading = true
      renderCreateListing()

      await waitFor(() => {
        expect(screen.getByTestId('submit-btn')).toBeDisabled()
      })
    })
  })

  describe('navigation blocking dialog', () => {
    it('shows blocking dialog when navigating during upload', async () => {
      mockIsLoading = true
      const { router } = renderCreateListing()

      await screen.findByRole('heading', { name: /dodaj ogłoszenie/i })

      await act(async () => {
        router.navigate('/other')
      })

      await waitFor(() => {
        const dialog = screen.getByRole('alertdialog')
        expect(dialog).toHaveAttribute('aria-modal', 'true')
        expect(dialog).toHaveAttribute('aria-labelledby')
        expect(dialog).toHaveAttribute('aria-describedby')

        const titleId = dialog.getAttribute('aria-labelledby')!
        const descId = dialog.getAttribute('aria-describedby')!
        expect(document.getElementById(titleId)?.textContent).toBe('Przerwać publikację?')
        expect(document.getElementById(descId)?.textContent).toContain(
          'publikacja zostanie anulowana, a przesłane zdjęcia usunięte',
        )
      })
    })

    it('says the listing will still be published when leaving during the save', async () => {
      mockIsLoading = true
      mockStage = 'saving'
      const { router } = renderCreateListing()

      await screen.findByRole('heading', { name: /dodaj ogłoszenie/i })

      await act(async () => {
        router.navigate('/other')
      })

      await waitFor(() => {
        const dialog = screen.getByRole('alertdialog')
        const descId = dialog.getAttribute('aria-describedby')!
        expect(document.getElementById(descId)?.textContent).toContain(
          'i tak zostanie opublikowane',
        )
      })
    })

    it('stays on page when clicking Kontynuuj', async () => {
      mockIsLoading = true
      const { router } = renderCreateListing()

      await screen.findByRole('heading', { name: /dodaj ogłoszenie/i })

      await act(async () => {
        router.navigate('/other')
      })

      await waitFor(() => {
        expect(screen.getByRole('alertdialog')).toBeInTheDocument()
      })

      fireEvent.click(screen.getByRole('button', { name: 'Kontynuuj' }))

      await waitFor(() => {
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
        expect(router.state.location.pathname).toBe('/listing/create')
      })
    })

    it('leaves page when clicking Opuść', async () => {
      mockIsLoading = true
      const { router } = renderCreateListing()

      await screen.findByRole('heading', { name: /dodaj ogłoszenie/i })

      await act(async () => {
        router.navigate('/other')
      })

      await waitFor(() => {
        expect(screen.getByRole('alertdialog')).toBeInTheDocument()
      })

      fireEvent.click(screen.getByRole('button', { name: 'Opuść' }))

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/other')
      })
    })

    it('closes dialog on Escape key', async () => {
      mockIsLoading = true
      const { router } = renderCreateListing()

      await screen.findByRole('heading', { name: /dodaj ogłoszenie/i })

      await act(async () => {
        router.navigate('/other')
      })

      await waitFor(() => {
        expect(screen.getByRole('alertdialog')).toBeInTheDocument()
      })

      fireEvent.keyDown(document, { key: 'Escape' })

      await waitFor(() => {
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
        expect(router.state.location.pathname).toBe('/listing/create')
      })
    })

    it('closes dialog on backdrop click', async () => {
      mockIsLoading = true
      const { router } = renderCreateListing()

      await screen.findByRole('heading', { name: /dodaj ogłoszenie/i })

      await act(async () => {
        router.navigate('/other')
      })

      await waitFor(() => {
        expect(screen.getByRole('alertdialog')).toBeInTheDocument()
      })

      const backdrop = screen.getByRole('alertdialog').parentElement!
      fireEvent.click(backdrop)

      await waitFor(() => {
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
        expect(router.state.location.pathname).toBe('/listing/create')
      })
    })

    it('does not block navigation when not loading', async () => {
      const { router } = renderCreateListing()

      await screen.findByRole('heading', { name: /dodaj ogłoszenie/i })

      await act(async () => {
        router.navigate('/other')
      })

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/other')
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
      })
    })
  })
})
