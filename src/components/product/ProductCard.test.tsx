
// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { mockListings } from '../../data/mockListings'
import type { Listing } from '../../types/listing'
import { CONDITION_LABELS } from '../../utils/constants'
import { ProductCard } from './ProductCard'

function findFixture(predicate: (listing: Listing) => boolean): Listing {
  const listing = mockListings.find(predicate)
  if (!listing) throw new Error('Missing ProductCard fixture in mockListings')
  return listing
}

const fashion = findFixture(
  (listing) =>
    listing.category === 'fashion' && listing.subcategory === 'women',
)
const electronics = findFixture(
  (listing) => listing.category === 'electronics' && !listing.size,
)

function renderCard(
  props: Partial<Parameters<typeof ProductCard>[0]> & { listing: Listing },
) {
  return render(
    <MemoryRouter>
      <ProductCard {...props} />
    </MemoryRouter>,
  )
}

/** Intl uses non-breaking spaces in prices. */
const normalize = (text: string | null) => text?.replace(/\s/g, ' ')

/** Shows the React Router state the card link passed (Issue #14 → "Wróć do wyników"). */
function StateProbe() {
  const { pathname, state } = useLocation()
  return <output data-testid="state">{pathname + ' ' + JSON.stringify(state)}</output>
}

describe('ProductCard', () => {
  it('passes the page it was opened from, filters and page included', () => {
    render(
      <MemoryRouter initialEntries={['/marketplace?category=fashion&page=2']}>
        <Routes>
          <Route path="/marketplace" element={<ProductCard listing={fashion} />} />
          <Route path="/product/:id" element={<StateProbe />} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('link', { name: fashion.title }))

    expect(screen.getByTestId('state')).toHaveTextContent(
      `/product/${fashion.id} {"from":{"pathname":"/marketplace","search":"?category=fashion&page=2"}}`,
    )
  })

  it('links the title to the product details page', () => {
    renderCard({ listing: fashion })

    const link = screen.getByRole('link', { name: fashion.title })
    expect(link).toHaveAttribute('href', `/product/${fashion.id}`)
    expect(
      screen.getByRole('heading', { level: 3, name: fashion.title }),
    ).toBeInTheDocument()
  })

  it('shows the first image as decorative (title is announced once, via the link)', () => {
    const { container } = renderCard({ listing: fashion })

    const image = container.querySelector('img')
    expect(image).toHaveAttribute('src', fashion.images[0]?.thumbUrl)
    expect(image).toHaveAttribute('alt', '')
  })

  it('shows category with fashion subcategory, size, condition and PLN price', () => {
    renderCard({ listing: fashion })

    expect(screen.getByText('Moda · Kobiety')).toBeInTheDocument()

    const article = screen.getByRole('article')

    expect(normalize(article.textContent)).toContain(
      `Rozmiar: ${fashion.size}`,
    )

    expect(article).toHaveTextContent(CONDITION_LABELS[fashion.condition])

    expect(normalize(article.textContent)).toMatch(/Cena: [\d ]+(,\d{2})? zł/)
  })

  it('omits subcategory and size when the listing has none', () => {
    renderCard({ listing: electronics })

    expect(screen.getByText('Elektronika')).toBeInTheDocument()
    expect(screen.queryByText(/Rozmiar:/)).not.toBeInTheDocument()
  })

  it('marks sold listings', () => {
    renderCard({ listing: { ...fashion, isSold: true } })

    expect(screen.getByText('Sprzedane')).toBeInTheDocument()
  })

  it('hides the favorite button without a handler', () => {
    renderCard({ listing: fashion })

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('reports favorite toggles with the listing id and exposes pressed state', () => {
    const onToggleFavorite = vi.fn()

    renderCard({
      listing: fashion,
      isFavorite: true,
      onToggleFavorite,
    })

    const button = screen.getByRole('button', {
      name: `Ulubione: ${fashion.title}`,
    })

    expect(button).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(button)

    expect(onToggleFavorite).toHaveBeenCalledTimes(1)
    expect(onToggleFavorite).toHaveBeenCalledWith(fashion.id)
  })

  it('keeps the same accessible name in both states (state comes from aria-pressed)', () => {
    const { rerender } = renderCard({
      listing: fashion,
      isFavorite: false,
      onToggleFavorite: () => {},
    })

    const name = `Ulubione: ${fashion.title}`

    expect(screen.getByRole('button', { name })).toHaveAttribute(
      'aria-pressed',
      'false',
    )

    rerender(
      <MemoryRouter>
        <ProductCard listing={fashion} isFavorite onToggleFavorite={() => {}} />
      </MemoryRouter>,
    )

    expect(screen.getByRole('button', { name })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  describe('favorite save state (Issue #59)', () => {
    it('marks the heart busy while saving and ignores clicks then, without disabling it', () => {
      const onToggleFavorite = vi.fn()
      renderCard({ listing: fashion, onToggleFavorite, isFavoritePending: true })
      const button = screen.getByRole('button', { name: `Ulubione: ${fashion.title}` })

      expect(button).toHaveAttribute('aria-busy', 'true')
      expect(button).toBeEnabled()
      button.focus()
      fireEvent.click(button)

      expect(onToggleFavorite).not.toHaveBeenCalled()
      expect(button).toHaveFocus()
    })

    it('shows a failed save as visible Polish text', () => {
      renderCard({
        listing: fashion,
        onToggleFavorite: () => {},
        favoriteError: 'Nie udało się zapisać zmiany w ulubionych. Spróbuj ponownie.',
      })

      expect(screen.getByText(/Nie udało się zapisać/)).toBeVisible()
    })

    it('has no live region of its own (the grid announces, one region per list)', () => {
      renderCard({ listing: fashion, onToggleFavorite: () => {}, favoriteError: 'Błąd' })

      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })
  })
})
