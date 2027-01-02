// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { STALE_DATA_MESSAGE } from '../components/ui/StaleDataNotice'
import { mockListings } from '../data/mockListings'
import { KEEP_LISTENING_MS } from '../hooks/keptListeners'
import { FEATURED_COUNT } from '../hooks/useFeaturedListings'
import { LISTINGS_OFFLINE_ERROR } from '../redux/slices/listingResultsSlice'
import { fakeCatalog } from '../test/fakeCatalog'
import { renderWithProviders } from '../test/renderWithProviders'
import type { Listing } from '../types/listing'
import { DEFAULT_LISTING_FILTERS } from '../utils/listingFilters'
import { Home } from './Home'

/** HOME with the server's answer; `null` while it has not come yet. */
function renderHome(listings: readonly Listing[] | null = mockListings, fromCache = false) {
  const catalog = fakeCatalog(listings, fromCache)
  return { catalog, ...renderWithProviders(<Home />) }
}

const newestAvailable = mockListings
  .filter((listing) => !listing.isSold)
  .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))

const featuredRegion = () =>
  screen.getByRole('region', { name: 'Świeżo dodane' })

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Home', () => {
  describe('structure', () => {
    it('has exactly one h1 and h2 headings for every section', () => {
      renderHome()

      const h1s = screen.getAllByRole('heading', { level: 1 })
      expect(h1s).toHaveLength(1)
      expect(h1s[0]).toHaveAccessibleName('Daj rzeczom drugie życie')

      expect(
        screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
      ).toEqual([
        'Przeglądaj kategorie',
        'Świeżo dodane',
        'Moda może krążyć. I dobrze jej to robi.',
      ])
    })

    it('labels each section region by its heading', () => {
      renderHome()

      for (const name of [
        'Daj rzeczom drugie życie',
        'Przeglądaj kategorie',
        'Świeżo dodane',
        'Moda może krążyć. I dobrze jej to robi.',
      ]) {
        expect(screen.getByRole('region', { name })).toBeInTheDocument()
      }
    })
  })

  describe('hero', () => {
    it('links the CTAs to the marketplace and to listing creation', () => {
      renderHome()
      const hero = screen.getByRole('region', { name: 'Daj rzeczom drugie życie' })

      expect(within(hero).getByRole('link', { name: 'Odkrywaj perełki' })).toHaveAttribute(
        'href',
        '/marketplace',
      )
      expect(
        within(hero).getByRole('link', { name: 'Zacznij sprzedawać' }),
      ).toHaveAttribute('href', '/listing/create')
    })

    it('describes the hero photo', () => {
      renderHome()

      expect(
        screen.getByRole('img', {
          name: 'Starannie wybrane ubrania wiszące w jasnym studio',
        }),
      ).toBeInTheDocument()
    })

    // Issue #79: the hero is the largest paint, so it loads at once and a phone
    // gets a smaller file than a 1440 px screen.
    it('loads the hero photo eagerly, in a size that fits the screen', () => {
      renderHome()
      const hero = screen.getByRole('img', { name: 'Starannie wybrane ubrania wiszące w jasnym studio' })

      expect(hero).not.toHaveAttribute('loading', 'lazy')
      expect(hero).toHaveAttribute('fetchpriority', 'high')
      expect(hero.getAttribute('srcset')).toMatch(/hero-480\.avif 480w, .*hero-720\.avif 720w, .*hero-1080\.avif 1080w, .*hero-1440\.avif 1440w$/)
      // The photo's width in the layout, not the whole screen (Issue #84).
      expect(hero).toHaveAttribute('sizes', '(min-width: 1376px) 689px, (min-width: 768px) calc(54.5vw - 61px), calc(100vw - 32px)')
    })
  })

  describe('categories', () => {
    it('lists every category with a pre-filtered link', () => {
      renderHome()
      const section = screen.getByRole('region', { name: 'Przeglądaj kategorie' })

      const items = within(section).getAllByRole('listitem')
      expect(items).toHaveLength(7)

      const women = within(section).getByRole('link', { name: /Kobiety/ })
      expect(women).toHaveAttribute(
        'href',
        '/marketplace?category=fashion&subcategory=women',
      )

      expect(
        within(section).getByRole('link', { name: 'Zobacz wszystkie' }),
      ).toHaveAttribute('href', '/marketplace')
    })

    // Issue #84: a count would mean reading the whole collection on every visit.
    it('shows no offer counts, and the links work before the listings load', () => {
      renderHome(null)
      const section = screen.getByRole('region', { name: 'Przeglądaj kategorie' })

      expect(within(section).queryByText(/ofert/)).not.toBeInTheDocument()
      // Category links work regardless of the data state.
      expect(within(section).getAllByRole('link', { name: /Dom|Sport/ })).toHaveLength(2)
    })
  })

  describe('featured listings states', () => {
    it('shows a loading status with skeletons before data arrives', () => {
      renderHome(null)

      expect(within(featuredRegion()).getByRole('status')).toHaveTextContent(
        'Ładowanie produktów…',
      )
      expect(within(featuredRegion()).queryByRole('list')).not.toBeInTheDocument()
    })

    it('shows the newest available products, linking to their details', () => {
      renderHome()

      const cards = within(featuredRegion()).getAllByRole('article')
      expect(cards).toHaveLength(FEATURED_COUNT)

      const expected = newestAvailable.slice(0, FEATURED_COUNT)
      expected.forEach((listing, index) => {
        expect(
          within(cards[index]).getByRole('link', { name: listing.title }),
        ).toHaveAttribute('href', `/product/${listing.id}`)
      })
      expect(within(featuredRegion()).queryByText('Sprzedane')).not.toBeInTheDocument()
    })

    it('reads the newest listings only, never more (Issue #84)', () => {
      const { catalog } = renderHome()

      expect(catalog.first).toHaveBeenCalledOnce()
      expect(catalog.first.mock.calls[0].slice(0, 2)).toEqual([DEFAULT_LISTING_FILTERS, FEATURED_COUNT])
      expect(catalog.page).not.toHaveBeenCalled()
    })

    it('stops listening some time after the page is left', () => {
      vi.useFakeTimers()
      const { catalog, unmount } = renderHome()
      expect(catalog.listeners.size).toBe(1)
      unmount()
      vi.advanceTimersByTime(KEEP_LISTENING_MS)
      expect(catalog.listeners.size).toBe(0)
      vi.useRealTimers()
    })

    it('shows a listener error with a retry that subscribes again and recovers', () => {
      const { catalog } = renderHome(null)
      catalog.fail()

      const alert = within(featuredRegion()).getByRole('alert')
      expect(alert).toHaveTextContent('Usługa jest chwilowo niedostępna. Spróbuj ponownie.')

      fireEvent.click(within(alert).getByRole('button', { name: 'Spróbuj ponownie' }))
      expect(catalog.first).toHaveBeenCalledTimes(2)
      catalog.emit(mockListings)

      expect(within(featuredRegion()).getAllByRole('article')).toHaveLength(FEATURED_COUNT)
    })

    it('shows a listing added elsewhere without a reload', () => {
      const { catalog } = renderHome(null)
      catalog.emit([])
      expect(
        within(featuredRegion()).getByRole('heading', { name: 'Jeszcze nic tu nie ma' }),
      ).toBeInTheDocument()

      catalog.emit([newestAvailable[0]])

      expect(
        within(featuredRegion()).getByRole('link', { name: newestAvailable[0].title }),
      ).toBeInTheDocument()
    })

    it('says that cached listings may be out of date', () => {
      renderHome(mockListings, true)

      expect(within(featuredRegion()).getByRole('status')).toHaveTextContent(
        STALE_DATA_MESSAGE,
      )
      expect(within(featuredRegion()).getAllByRole('article')).toHaveLength(FEATURED_COUNT)
    })

    it('shows a connection error instead of an empty catalogue for an empty cache', () => {
      renderHome([], true)

      expect(within(featuredRegion()).getByRole('alert')).toHaveTextContent(
        LISTINGS_OFFLINE_ERROR,
      )
      expect(
        within(featuredRegion()).queryByRole('heading', { name: 'Jeszcze nic tu nie ma' }),
      ).not.toBeInTheDocument()
    })

    it('shows an empty state with a call to action when there are no listings', () => {
      renderHome([])

      expect(
        within(featuredRegion()).getByRole('heading', { name: 'Jeszcze nic tu nie ma' }),
      ).toBeInTheDocument()
      expect(
        within(featuredRegion()).getByRole('link', { name: 'Dodaj pierwsze ogłoszenie' }),
      ).toHaveAttribute('href', '/listing/create')
    })

    it('treats only-sold listings as empty', () => {
      renderHome(mockListings.map((listing) => ({ ...listing, isSold: true })))

      expect(
        within(featuredRegion()).getByRole('heading', { name: 'Jeszcze nic tu nie ma' }),
      ).toBeInTheDocument()
    })
  })
})
