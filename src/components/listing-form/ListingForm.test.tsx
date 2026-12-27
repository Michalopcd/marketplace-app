// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { ListingForm, type ListingFormData } from './ListingForm'
import type { NewImageFile } from './imageTypes'

vi.mock('../../services/imageService', () => ({
  processImage: vi.fn().mockResolvedValue({
    ok: true,
    image: {
      main: new Blob(['main'], { type: 'image/webp' }),
      thumb: new Blob(['thumb'], { type: 'image/webp' }),
      width: 800,
      height: 600,
      mimeType: 'image/webp',
      extension: 'webp',
    },
  }),
}))

function createMockImage(overrides: Partial<NewImageFile> = {}): NewImageFile {
  return {
    kind: 'new',
    id: `img-${Math.random()}`,
    file: new File(['data'], 'photo.jpg', { type: 'image/jpeg' }),
    previewUrl: 'blob:http://localhost/fake',
    processed: {
      main: new Blob(['main'], { type: 'image/webp' }),
      thumb: new Blob(['thumb'], { type: 'image/webp' }),
      width: 800,
      height: 600,
      mimeType: 'image/webp' as const,
      extension: 'webp' as const,
    },
    processing: false,
    error: null,
    ...overrides,
  }
}

const VALID_VALUES = {
  title: 'Kurtka zimowa',
  description: 'Ciepła kurtka w świetnym stanie, rozmiar L.',
  price: '149,99',
  category: 'electronics' as const,
  condition: 'good' as const,
}

beforeEach(() => {
  vi.stubGlobal('URL', {
    ...globalThis.URL,
    createObjectURL: vi.fn(() => 'blob:http://localhost/mock'),
    revokeObjectURL: vi.fn(),
  })
})

describe('ListingForm', () => {
  it('renders heading for create mode', () => {
    render(<ListingForm onSubmit={vi.fn()} />)
    expect(screen.getByRole('heading', { name: /dodaj ogłoszenie/i })).toBeInTheDocument()
  })

  it('renders heading for edit mode', () => {
    render(<ListingForm onSubmit={vi.fn()} isEdit />)
    expect(screen.getByRole('heading', { name: /edytuj ogłoszenie/i })).toBeInTheDocument()
  })

  it('renders all form fields', () => {
    render(<ListingForm onSubmit={vi.fn()} />)
    expect(screen.getByLabelText(/tytuł/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/opis/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/cena/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/kategoria/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/stan/i)).toBeInTheDocument()
  })

  it('has no location field: location comes from the seller profile (D6)', () => {
    render(<ListingForm onSubmit={vi.fn()} />)
    expect(screen.queryByLabelText(/lokalizacja/i)).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/warszawa/i)).not.toBeInTheDocument()
  })

  it('renders submit button', () => {
    render(<ListingForm onSubmit={vi.fn()} />)
    expect(screen.getByRole('button', { name: /opublikuj ogłoszenie/i })).toBeInTheDocument()
  })

  it('renders edit submit button in edit mode', () => {
    render(<ListingForm onSubmit={vi.fn()} isEdit />)
    expect(screen.getByRole('button', { name: /zapisz zmiany/i })).toBeInTheDocument()
  })

  it('shows validation errors on empty submit', async () => {
    render(<ListingForm onSubmit={vi.fn()} />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /opublikuj/i }))
    })

    await waitFor(() => {
      expect(screen.getByText(/formularz zawiera błędy/i)).toBeInTheDocument()
    })
  })

  // Regression (Issue #41, found by E2E): the summary appeared, the messages under the fields did not.
  it('shows the message under each invalid field and focuses the first one', async () => {
    render(<ListingForm onSubmit={vi.fn()} />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /opublikuj/i }))
    })

    expect(await screen.findByText('Podaj tytuł ogłoszenia.')).toBeInTheDocument()
    expect(screen.getByText('Podaj opis ogłoszenia.')).toBeInTheDocument()
    expect(screen.getByText('Podaj cenę.')).toBeInTheDocument()
    expect(screen.getByText('Wybierz kategorię.')).toBeInTheDocument()
    expect(screen.getByLabelText('Tytuł')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Tytuł')).toHaveFocus()
  })

  it('shows server error', () => {
    render(<ListingForm onSubmit={vi.fn()} serverError="Błąd serwera" />)
    expect(screen.getByText('Błąd serwera')).toBeInTheDocument()
  })

  it('disables form while submitting', () => {
    render(<ListingForm onSubmit={vi.fn()} isSubmitting />)
    expect(screen.getByLabelText(/tytuł/i)).toBeDisabled()
  })

  it('shows submitting text in button', () => {
    render(<ListingForm onSubmit={vi.fn()} isSubmitting />)
    expect(screen.getByRole('button', { name: /publikowanie/i })).toBeInTheDocument()
  })

  it('shows category options', () => {
    render(<ListingForm onSubmit={vi.fn()} />)
    expect(screen.getByText('Moda')).toBeInTheDocument()
    expect(screen.getByText('Elektronika')).toBeInTheDocument()
    expect(screen.getByText('Dom')).toBeInTheDocument()
    expect(screen.getByText('Sport')).toBeInTheDocument()
    expect(screen.getByText('Inne')).toBeInTheDocument()
  })

  it('shows condition options', () => {
    render(<ListingForm onSubmit={vi.fn()} />)
    expect(screen.getByText('Nowy')).toBeInTheDocument()
    expect(screen.getByText('Jak nowy')).toBeInTheDocument()
    expect(screen.getByText('Dobry')).toBeInTheDocument()
    expect(screen.getByText('Zadowalający')).toBeInTheDocument()
  })

  it('does not show subcategory when category is not fashion', () => {
    render(<ListingForm onSubmit={vi.fn()} />)
    expect(screen.queryByLabelText(/podkategoria/i)).not.toBeInTheDocument()
  })

  it('shows subcategory when fashion is selected', async () => {
    render(<ListingForm onSubmit={vi.fn()} />)

    await act(async () => {
      fireEvent.change(screen.getByLabelText(/kategoria/i), { target: { value: 'fashion' } })
    })

    await waitFor(() => {
      expect(screen.getByLabelText(/podkategoria/i)).toBeInTheDocument()
    })
  })

  it('renders images section', () => {
    render(<ListingForm onSubmit={vi.fn()} />)
    expect(screen.getByText(/przeciągnij zdjęcia/i)).toBeInTheDocument()
  })

  it('submits valid form with images', async () => {
    const onSubmit = vi.fn()
    const mockImages = [createMockImage()]

    render(
      <ListingForm
        onSubmit={onSubmit}
        initialImages={mockImages}
        initialValues={VALID_VALUES}
      />,
    )

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /opublikuj/i }))
    })

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1)
      const data: ListingFormData = onSubmit.mock.calls[0][0]
      expect(data.values.title).toBe('Kurtka zimowa')
      expect(data.values.price).toBe(149.99)
      expect(data.images).toHaveLength(1)
    })
  })

  it('shows image error when submitting without images', async () => {
    render(
      <ListingForm onSubmit={vi.fn()} initialValues={VALID_VALUES} />,
    )

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /opublikuj/i }))
    })

    await waitFor(() => {
      expect(screen.getByText(/dodaj co najmniej 1 zdjęcie/i)).toBeInTheDocument()
    })
  })

  it('does not submit more photos than the limit', async () => {
    const onSubmit = vi.fn()
    render(
      <ListingForm
        onSubmit={onSubmit}
        initialValues={VALID_VALUES}
        initialImages={Array.from({ length: 11 }, () => createMockImage())}
      />,
    )

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /opublikuj/i }))
    })

    expect(await screen.findByText('Możesz dodać maksymalnie 10 zdjęć.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('renders footer when provided', () => {
    render(<ListingForm onSubmit={vi.fn()} footer={<p>Footer content</p>} />)
    expect(screen.getByText('Footer content')).toBeInTheDocument()
  })

  it('renders price input with decimal inputMode', () => {
    render(<ListingForm onSubmit={vi.fn()} />)
    expect(screen.getByLabelText(/cena/i)).toHaveAttribute('inputmode', 'decimal')
  })

  it('disables submit button when images are processing', () => {
    const processingImage = createMockImage({ processing: true, processed: null })
    render(
      <ListingForm
        onSubmit={vi.fn()}
        initialImages={[processingImage]}
        initialValues={VALID_VALUES}
      />,
    )

    const btn = screen.getByRole('button', { name: /przetwarzanie zdjęć/i })
    expect(btn).toBeDisabled()
  })

  it('blocks submit when any image has an error', () => {
    const errorImage = createMockImage({ error: 'Uszkodzony', processed: null })
    const goodImage = createMockImage()

    render(
      <ListingForm
        onSubmit={vi.fn()}
        initialImages={[errorImage, goodImage]}
        initialValues={VALID_VALUES}
      />,
    )

    const btn = screen.getByRole('button', { name: /usuń zdjęcia z błędami/i })
    expect(btn).toBeDisabled()
  })

  it('prevents double submit via isSubmitting prop', () => {
    render(
      <ListingForm
        onSubmit={vi.fn()}
        isSubmitting
        initialImages={[createMockImage()]}
        initialValues={VALID_VALUES}
      />,
    )

    const btn = screen.getByRole('button', { name: /publikowanie/i })
    expect(btn).toBeInTheDocument()
    expect(screen.getByLabelText(/tytuł/i)).toBeDisabled()
  })

  it('catches async onSubmit error and shows it', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('Zapis nie powiódł się'))

    render(
      <ListingForm
        onSubmit={onSubmit}
        initialImages={[createMockImage()]}
        initialValues={VALID_VALUES}
      />,
    )

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /opublikuj/i }))
    })

    await waitFor(() => {
      expect(screen.getByText('Zapis nie powiódł się')).toBeInTheDocument()
    })
  })

  it('submits values without a location key', async () => {
    const onSubmit = vi.fn()

    render(
      <ListingForm
        onSubmit={onSubmit}
        initialImages={[createMockImage()]}
        initialValues={VALID_VALUES}
      />,
    )

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /opublikuj/i }))
    })

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1)
      const data: ListingFormData = onSubmit.mock.calls[0][0]
      expect(data.values).not.toHaveProperty('location')
    })
  })

  it('clears subcategory and size when switching Moda → Elektronika → Moda', async () => {
    render(
      <ListingForm
        onSubmit={vi.fn()}
        initialValues={{
          ...VALID_VALUES,
          category: 'fashion' as const,
          subcategory: 'women',
          size: 'M',
        }}
      />,
    )

    await waitFor(() => {
      expect(screen.getByLabelText('Podkategoria')).toBeInTheDocument()
    })

    const categorySelect = screen.getByLabelText('Kategoria')

    await act(async () => {
      fireEvent.change(categorySelect, { target: { value: 'electronics' } })
    })

    await waitFor(() => {
      expect(screen.queryByLabelText('Podkategoria')).not.toBeInTheDocument()
    })

    await act(async () => {
      fireEvent.change(categorySelect, { target: { value: 'fashion' } })
    })

    await waitFor(() => {
      const subcategorySelect = screen.getByLabelText('Podkategoria') as HTMLSelectElement
      expect(subcategorySelect.value).toBe('')
    })
  })
})
