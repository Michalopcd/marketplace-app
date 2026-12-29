// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { STALE_DATA_MESSAGE } from '../components/ui/StaleDataNotice'
import { mockListings } from '../data/mockListings'
import { FEATURED_COUNT } from '../hooks/useFeaturedListings'
import {
  initialListingsState,
  LISTINGS_OFFLINE_ERROR,
  type ListingsState,
} from '../redux/slices/listingsSlice'
import { fakeListingsListener } from '../test/fakeListingsListener'
import { ListingsListener } from '../test/ListingsListener'
import { renderWithProviders } from '../test/renderWithProviders'
import { formatOfferCount } from '../utils/formatting'
import { Home } from './Home'

const loaded: ListingsState = {
  ...initialListingsState,
  status: 'succeeded',
  items: [...mockListings],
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
      renderWithProviders(<Home />, { preloadedState: { listings: loaded } })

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
      renderWithProviders(<Home />, { preloadedState: { listings: loaded } })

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
      renderWithProviders(<Home />, { preloadedState: { listings: loaded } })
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
      renderWithProviders(<Home />, { preloadedState: { listings: loaded } })

      expect(
        screen.getByRole('img', {
          name: 'Starannie wybrane ubrania wiszące w jasnym studio',
        }),
      ).toBeInTheDocument()
    })

    // Issue #79: the hero is the largest paint, so it loads at once and a phone
    // gets a smaller file than a 1440 px screen.
    it('loads the hero photo eagerly, in a size that fits the screen', () => {
      renderWithProviders(<Home />, { preloadedState: { listings: loaded } })
      const hero = screen.getByRole('img', { name: 'Starannie wybrane ubrania wiszące w jasnym studio' })

      expect(hero).not.toHaveAttribute('loading', 'lazy')
      expect(hero).toHaveAttribute('fetchpriority', 'high')
      expect(hero.getAttribute('srcset')).toMatch(/hero-480\.avif 480w, .*hero-720\.avif 720w, .*hero-1080\.avif 1080w, .*hero-1440\.avif 1440w$/)
      // The photo's width in the layout, not the whole screen (Issue #84).
      expect(hero).toHaveAttribute('sizes', '(min-width: 1376px) 689px, (min-width: 768px) calc(54.5vw - 61px), calc(100vw - 32px)')
    })
  })

  describe('categories', () => {
    it('lists every category with a pre-filtered link and its offer count', () => {
      renderWithProviders(<Home />, { preloadedState: { listings: loaded } })
      const section = screen.getByRole('region', { name: 'Przeglądaj kategorie' })

      const items = within(section).getAllByRole('listitem')
      expect(items).toHaveLength(7)

      const women = within(section).getByRole('link', { name: /Kobiety/ })
      expect(women).toHaveAttribute(
        'href',
        '/marketplace?category=fashion&subcategory=women',
      )
      const womenCount = newestAvailable.filter(
        (l) => l.category === 'fashion' && l.subcategory === 'women',
      ).length
      expect(women).toHaveTextContent(formatOfferCount(womenCount))

      expect(
        within(section).getByRole('link', { name: 'Zobacz wszystkie' }),
      ).toHaveAttribute('href', '/marketplace')
    })

    it('hides offer counts while loading', () => {
      renderWithProviders(<Home />)
      const section = screen.getByRole('region', { name: 'Przeglądaj kategorie' })

      expect(within(section).queryByText(/ofert/)).not.toBeInTheDocument()
      // Category links work regardless of the data state.
      expect(within(section).getAllByRole('link', { name: /Dom|Sport/ })).toHaveLength(2)
    })
  })

  describe('featured listings states', () => {
    it('shows a loading status with skeletons before data arrives', () => {
      renderWithProviders(<Home />)

      expect(within(featuredRegion()).getByRole('status')).toHaveTextContent(
        'Ładowanie produktów…',
      )
      expect(within(featuredRegion()).queryByRole('list')).not.toBeInTheDocument()
    })

    it('shows the newest available products, linking to their details', () => {
      renderWithProviders(<Home />, { preloadedState: { listings: loaded } })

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

    it('shows a listener error with a retry that subscribes again and recovers', () => {
      const listener = fakeListingsListener()
      renderWithProviders(
        <>
          <ListingsListener />
          <Home />
        </>,
      )
      listener.fail()

      const alert = within(featuredRegion()).getByRole('alert')
      expect(alert).toHaveTextContent('Usługa jest chwilowo niedostępna. Spróbuj ponownie.')

      fireEvent.click(within(alert).getByRole('button', { name: 'Spróbuj ponownie' }))
      expect(listener.spy).toHaveBeenCalledTimes(2)
      listener.emit(mockListings)

      expect(within(featuredRegion()).getAllByRole('article')).toHaveLength(FEATURED_COUNT)
    })

    it('shows a listing added elsewhere without a reload', () => {
      const listener = fakeListingsListener()
      renderWithProviders(
        <>
          <ListingsListener />
          <Home />
        </>,
      )
      listener.emit([])
      expect(
        within(featuredRegion()).getByRole('heading', { name: 'Jeszcze nic tu nie ma' }),
      ).toBeInTheDocument()

      listener.emit([newestAvailable[0]])

      expect(
        within(featuredRegion()).getByRole('link', { name: newestAvailable[0].title }),
      ).toBeInTheDocument()
    })

    it('says that cached listings may be out of date', () => {
      renderWithProviders(<Home />, {
        preloadedState: { listings: { ...loaded, isFromCache: true } },
      })

      expect(within(featuredRegion()).getByRole('status')).toHaveTextContent(
        STALE_DATA_MESSAGE,
      )
      expect(within(featuredRegion()).getAllByRole('article')).toHaveLength(FEATURED_COUNT)
    })

    it('shows a connection error instead of an empty catalogue for an empty cache', () => {
      renderWithProviders(<Home />, {
        preloadedState: { listings: { ...loaded, items: [], isFromCache: true } },
      })

      expect(within(featuredRegion()).getByRole('alert')).toHaveTextContent(
        LISTINGS_OFFLINE_ERROR,
      )
      expect(
        within(featuredRegion()).queryByRole('heading', { name: 'Jeszcze nic tu nie ma' }),
      ).not.toBeInTheDocument()
    })

    it('shows an empty state with a call to action when there are no listings', () => {
      renderWithProviders(<Home />, {
        preloadedState: { listings: { ...loaded, items: [] } },
      })

      expect(
        within(featuredRegion()).getByRole('heading', { name: 'Jeszcze nic tu nie ma' }),
      ).toBeInTheDocument()
      expect(
        within(featuredRegion()).getByRole('link', { name: 'Dodaj pierwsze ogłoszenie' }),
      ).toHaveAttribute('href', '/listing/create')
    })

    it('treats only-sold listings as empty', () => {
      renderWithProviders(<Home />, {
        preloadedState: {
          listings: {
            ...loaded,
            items: mockListings.map((listing) => ({ ...listing, isSold: true })),
          },
        },
      })

      expect(
        within(featuredRegion()).getByRole('heading', { name: 'Jeszcze nic tu nie ma' }),
      ).toBeInTheDocument()
    })
  })
})
