// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useLocation, useNavigate } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockListings } from '../data/mockListings'
import { STALE_DATA_MESSAGE } from '../components/ui/StaleDataNotice'
import { LISTINGS_OFFLINE_ERROR } from '../redux/slices/listingResultsSlice'
import { cursorAt, fakeCatalog } from '../test/fakeCatalog'
import { renderWithProviders } from '../test/renderWithProviders'
import type { Listing } from '../types/listing'
import { MARKETPLACE_PAGE_SIZE } from '../utils/constants'
import { formatOfferCount } from '../utils/formatting'
import { ListingError } from '../utils/listingErrors'
import { Marketplace } from './Marketplace'

const available = mockListings.filter((listing) => !listing.isSold)
/** Cards visible before "Załaduj więcej" (Issue #13): 20 of the 24 available listings. */
const FIRST_PAGE = Math.min(available.length, MARKETPLACE_PAGE_SIZE)

/** Shows the current URL so tests can assert what the page writes to it. */
function LocationProbe() {
  const { pathname, search } = useLocation()
  return <output data-testid="location">{pathname + search}</output>
}

/** Stands in for the browser's Back button (MemoryRouter has no browser chrome). */
function BackProbe() {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => void navigate(-1)}>
      test: wstecz
    </button>
  )
}

/** The page with the server's answer; `null` while it has not come yet. */
function renderMarketplace(route = '/marketplace', listings: readonly Listing[] | null = mockListings, fromCache = false) {
  const catalog = fakeCatalog(listings, fromCache)
  const view = renderWithProviders(
    <>
      <Marketplace />
      <LocationProbe />
      <BackProbe />
    </>,
    { route },
  )
  return { ...view, catalog }
}

const location = () => screen.getByTestId('location').textContent
const results = () => screen.getByRole('region', { name: 'Lista produktów' })
const cards = () => within(results()).queryAllByRole('article')
const searchBox = () =>
  screen.getByRole('searchbox', { name: 'Szukaj produktów' })
const resultCount = () =>
  screen
    .getAllByRole('status')
    .find((el) => el.dataset.resultCount !== undefined)

function search(text: string) {
  fireEvent.change(searchBox(), { target: { value: text } })
  fireEvent.submit(screen.getByRole('search'))
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Marketplace', () => {
  describe('structure', () => {
    it('has one h1 for all products and a labelled results region', () => {
      renderMarketplace()

      const h1s = screen.getAllByRole('heading', { level: 1 })
      expect(h1s).toHaveLength(1)
      expect(h1s[0]).toHaveTextContent('Wszystkie produkty')
      expect(
        within(results()).getByRole('heading', {
          level: 2,
          name: 'Lista produktów',
        }),
      ).toBeInTheDocument()
    })
  })

  describe('list', () => {
    it('shows the first page of available listings, without counting the rest (Issue #84)', () => {
      const { catalog } = renderMarketplace()

      expect(cards()).toHaveLength(FIRST_PAGE)
      expect(resultCount()).toHaveTextContent('Pokazujemy najnowsze oferty')
      expect(catalog.first).toHaveBeenCalledOnce()
      expect(catalog.page).not.toHaveBeenCalled()
    })

    it('never shows sold listings', () => {
      renderMarketplace()

      for (const sold of mockListings.filter((listing) => listing.isSold)) {
        expect(
          within(results()).queryByText(sold.title),
        ).not.toBeInTheDocument()
      }
    })

    it('links every card to its product page', async () => {
      renderMarketplace('/marketplace?page=2')
      await waitFor(() => expect(cards()).toHaveLength(available.length))

      const sortedAvailable = available.toSorted(
        (a, b) =>
          b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
      )

      const productCards = cards()

      expect(productCards).toHaveLength(sortedAvailable.length)

      sortedAvailable.forEach((listing, index) => {
        const card = productCards[index]

        expect(
          within(card).getByRole('link', { name: listing.title }),
        ).toHaveAttribute('href', `/product/${listing.id}`)
      })
    })
  })

  describe('URL filters', () => {
    it('reads a category link from the navigation', () => {
      renderMarketplace('/marketplace?category=fashion&subcategory=women')

      const women = available.filter(
        (l) => l.category === 'fashion' && l.subcategory === 'women',
      )
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
        'Kobiety',
      )
      expect(cards()).toHaveLength(women.length)
    })

    it('reads the search query into the field and the results', () => {
      renderMarketplace('/marketplace?query=kurtka')

      const hits = available.filter((l) =>
        l.title.toLowerCase().includes('kurtka'),
      )
      expect(searchBox()).toHaveValue('kurtka')
      expect(cards()).toHaveLength(hits.length)
      expect(resultCount()).toHaveTextContent(
        `${formatOfferCount(hits.length)} dla „kurtka”`,
      )
    })
  })

  describe('search', () => {
    it('writes the query to the URL and narrows the results', () => {
      renderMarketplace()

      search('lampa')

      expect(location()).toBe('/marketplace?query=lampa')
      expect(cards().length).toBeGreaterThan(0)
      expect(cards().length).toBeLessThan(available.length)
    })

    it('keeps the category filter when searching', () => {
      renderMarketplace('/marketplace?category=electronics')

      search('aparat')

      expect(location()).toBe('/marketplace?query=aparat&category=electronics')
    })

    it('removes the query from the URL when cleared', () => {
      renderMarketplace('/marketplace?query=kurtka')

      fireEvent.click(
        screen.getByRole('button', { name: 'Wyczyść wyszukiwanie' }),
      )

      expect(location()).toBe('/marketplace')
      expect(cards()).toHaveLength(FIRST_PAGE)
    })
  })

  describe('no results', () => {
    it('explains the empty result and resets search and filters', () => {
      renderMarketplace('/marketplace?query=rower%20górski&category=home')

      expect(cards()).toHaveLength(0)
      expect(
        within(results()).getByRole('heading', { name: 'Brak wyników' }),
      ).toBeInTheDocument()
      expect(within(results()).getByText(/„rower górski”/)).toBeInTheDocument()
      expect(resultCount()).toHaveTextContent(
        `${formatOfferCount(0)} dla „rower górski”`,
      )

      fireEvent.click(
        screen.getByRole('button', { name: 'Wyczyść wyszukiwanie i filtry' }),
      )

      expect(location()).toBe('/marketplace')
      expect(searchBox()).toHaveValue('')
      expect(cards()).toHaveLength(FIRST_PAGE)
      // The button unmounts with the empty state; focus must not fall back to <body>.
      expect(searchBox()).toHaveFocus()
    })

    it('describes an empty category without a search query', () => {
      const homeOnly = available.filter((l) => l.category === 'home')
      renderMarketplace('/marketplace?category=sports', homeOnly)

      expect(
        within(results()).getByRole('heading', { name: 'Brak wyników' }),
      ).toBeInTheDocument()
      expect(
        within(results()).getByText(
          'Nie znaleźliśmy produktów spełniających wybrane kryteria.',
        ),
      ).toBeInTheDocument()
    })
  })

  describe('request states', () => {
    it('shows skeletons and hides the count while loading', () => {
      renderMarketplace('/marketplace', null)

      expect(screen.getByText('Ładowanie produktów…')).toBeInTheDocument()
      expect(cards()).toHaveLength(0)
      expect(resultCount()).toBeEmptyDOMElement()
    })

    it('shows a listener error and subscribes again on retry', () => {
      const { catalog } = renderMarketplace('/marketplace', null)
      catalog.fail()

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Usługa jest chwilowo niedostępna. Spróbuj ponownie.',
      )
      expect(resultCount()).toBeEmptyDOMElement()

      fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }))
      expect(catalog.first).toHaveBeenCalledTimes(2)
      catalog.emit(mockListings)
      expect(cards()).toHaveLength(FIRST_PAGE)
    })

    it('drops the listings when the listener fails, instead of showing them as current', () => {
      const { catalog } = renderMarketplace('/marketplace', null)
      catalog.emit(mockListings)
      expect(cards()).toHaveLength(FIRST_PAGE)

      catalog.fail()

      expect(cards()).toHaveLength(0)
      expect(screen.getByRole('alert')).toBeInTheDocument()
    })

    it('shows new, changed and deleted listings without a reload', () => {
      const [first, second] = available
      const { catalog } = renderMarketplace('/marketplace', null)

      catalog.emit([first])
      expect(cards()).toHaveLength(1)

      catalog.emit([first, second])
      expect(within(results()).getByRole('link', { name: second.title })).toBeInTheDocument()

      catalog.emit([{ ...first, title: 'Zmieniony tytuł' }, second])
      expect(within(results()).getByRole('link', { name: 'Zmieniony tytuł' })).toBeInTheDocument()

      catalog.emit([second])
      expect(cards()).toHaveLength(1)
      expect(within(results()).queryByRole('link', { name: 'Zmieniony tytuł' })).toBeNull()
    })

    it('keeps the search applied when new listings arrive', () => {
      const { catalog } = renderMarketplace('/marketplace?query=p%C5%82aszcz', null)
      catalog.emit(mockListings)
      const matching = cards().length
      expect(matching).toBeGreaterThan(0)

      const other = available.find((listing) => !/płaszcz/i.test(listing.title))
      if (!other) throw new Error('fixture needs a listing without "płaszcz"')
      catalog.emit([...mockListings, { ...other, id: 'new-listing' }])

      expect(cards()).toHaveLength(matching)
    })

    it('shows an empty catalogue with a link to add the first listing', () => {
      renderMarketplace('/marketplace', [])

      expect(
        within(results()).getByRole('heading', {
          name: 'Jeszcze nic tu nie ma',
        }),
      ).toBeInTheDocument()
      expect(
        within(results()).getByRole('link', { name: 'Dodaj pierwsze ogłoszenie' }),
      ).toHaveAttribute('href', '/listing/create')
    })

    it('says that cached listings may be out of date', () => {
      renderMarketplace('/marketplace', mockListings, true)

      expect(
        screen.getAllByRole('status').some((el) => el.textContent === STALE_DATA_MESSAGE),
      ).toBe(true)
      expect(cards()).toHaveLength(FIRST_PAGE)
    })

    it('shows a connection error, not an empty catalogue, for an empty cache', () => {
      renderMarketplace('/marketplace', [], true)

      expect(screen.getByRole('alert')).toHaveTextContent(LISTINGS_OFFLINE_ERROR)
      expect(
        within(results()).queryByRole('heading', { name: 'Jeszcze nic tu nie ma' }),
      ).not.toBeInTheDocument()
    })
  })

  describe('filters (Issue #12)', () => {
    const sidebar = () => screen.getByRole('complementary', { name: 'Filtry' })
    const sidebarRadio = (name: string) => within(sidebar()).getByRole('radio', { name })
    const priceField = (name: 'Cena minimalna' | 'Cena maksymalna') =>
      within(sidebar()).getByRole('textbox', { name })
    const sortSelect = () => screen.getByRole('combobox', { name: 'Sortuj' })

    it('reflects a category link from the navigation', () => {
      renderMarketplace('/marketplace?category=fashion&subcategory=men')

      expect(sidebarRadio('Moda')).toBeChecked()
      expect(sidebarRadio('Mężczyźni')).toBeChecked()
    })

    it('filters by category and updates the URL, heading and results', () => {
      renderMarketplace()

      fireEvent.click(sidebarRadio('Elektronika'))

      const electronics = available.filter((l) => l.category === 'electronics')
      expect(location()).toBe('/marketplace?category=electronics')
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Elektronika')
      expect(cards()).toHaveLength(electronics.length)
    })

    it('combines the condition filter with the search query', () => {
      renderMarketplace('/marketplace?query=kurtka')

      fireEvent.click(sidebarRadio('Dobry'))

      expect(location()).toBe('/marketplace?query=kurtka&condition=good')
      expect(searchBox()).toHaveValue('kurtka')
    })

    it('sorts by price', () => {
      renderMarketplace()

      fireEvent.change(sortSelect(), { target: { value: 'price-asc' } })

      const prices = available.map((l) => l.price).toSorted((a, b) => a - b)
      const shown = cards().map((card) => card.textContent ?? '')
      expect(location()).toBe('/marketplace?sortBy=price-asc')
      // Sorting resets pagination: the 20 cheapest, in ascending order.
      expect(shown).toHaveLength(FIRST_PAGE)
      expect(shown[0]).toContain(formatPriceText(prices[0]))
      expect(shown.at(-1)).toContain(formatPriceText(prices[FIRST_PAGE - 1]))
    })

    it('filters by a valid price range', () => {
      renderMarketplace()

      fireEvent.change(priceField('Cena minimalna'), { target: { value: '500' } })
      fireEvent.blur(priceField('Cena minimalna'))

      expect(location()).toBe('/marketplace?minPrice=500')
      expect(cards()).toHaveLength(available.filter((l) => l.price >= 500).length)
    })

    it('rejects an inverted price range without changing the URL or the list', () => {
      renderMarketplace()

      fireEvent.change(priceField('Cena minimalna'), { target: { value: '300' } })
      fireEvent.change(priceField('Cena maksymalna'), { target: { value: '100' } })
      fireEvent.blur(priceField('Cena maksymalna'))

      expect(
        within(sidebar()).getByText('Cena minimalna nie może być wyższa od maksymalnej.'),
      ).toBeInTheDocument()
      expect(location()).toBe('/marketplace')
      expect(cards()).toHaveLength(FIRST_PAGE)
      expect(priceField('Cena minimalna')).toHaveValue('300')
    })

    it('clears filters and sorting but keeps the search query', () => {
      renderMarketplace('/marketplace?query=kurtka&category=fashion&condition=good&sortBy=price-desc')

      const clear = within(sidebar()).getByRole('button', { name: 'Wyczyść filtry (2)' })
      clear.focus()
      fireEvent.click(clear)

      expect(location()).toBe('/marketplace?query=kurtka')
      expect(searchBox()).toHaveValue('kurtka')
      expect(sidebarRadio('Wszystkie')).toBeChecked()
      // Nothing left to clear, yet keyboard focus must not fall back to <body>.
      expect(clear).toHaveFocus()
      expect(clear).toHaveAttribute('aria-disabled', 'true')
    })

    it('drops price drafts the URL never held when filters are cleared', () => {
      renderMarketplace('/marketplace?minPrice=50')

      fireEvent.change(priceField('Cena maksymalna'), { target: { value: '10' } })
      fireEvent.blur(priceField('Cena maksymalna'))
      fireEvent.click(within(sidebar()).getByRole('button', { name: 'Wyczyść filtry (1)' }))

      expect(priceField('Cena minimalna')).toHaveValue('')
      expect(priceField('Cena maksymalna')).toHaveValue('')
      expect(
        within(sidebar()).queryByText('Cena minimalna nie może być wyższa od maksymalnej.'),
      ).not.toBeInTheDocument()
    })

    describe('mobile drawer', () => {
      const trigger = () => screen.getByRole('button', { name: /^Filtry/ })

      it('shows the active filter count and filters from inside the panel', () => {
        renderMarketplace('/marketplace?category=home')

        expect(trigger()).toHaveAccessibleName('Filtry, 1 aktywny')
        fireEvent.click(trigger())
        const panel = screen.getByRole('dialog', { name: 'Filtry' })

        fireEvent.click(within(panel).getByRole('radio', { name: 'Sport' }))

        const sports = available.filter((l) => l.category === 'sports')
        expect(location()).toBe('/marketplace?category=sports')
        fireEvent.click(
          within(panel).getByRole('button', { name: `Pokaż ${formatOfferCount(sports.length)}` }),
        )
        expect(panel).not.toHaveAttribute('open')
      })
    })
  })

  describe('load more (Issue #13)', () => {
    const loadMoreButton = () => screen.queryByRole('button', { name: 'Załaduj więcej' })
    const shownStatus = () =>
      screen.getAllByRole('status').find((el) => el.textContent?.startsWith('Wyświetlono'))

    it('shows the first 20 offers and says so, with a "load more" button', () => {
      renderMarketplace()

      expect(cards()).toHaveLength(FIRST_PAGE)
      expect(shownStatus()).toHaveTextContent(`Wyświetlono: ${formatOfferCount(FIRST_PAGE)}`)
      expect(loadMoreButton()).toBeInTheDocument()
    })

    it('loads the next page into the URL and moves focus to the first new card', async () => {
      renderMarketplace('/marketplace?sortBy=price-asc')

      fireEvent.click(loadMoreButton()!)
      await waitFor(() => expect(loadMoreButton()).not.toBeInTheDocument())

      expect(location()).toBe('/marketplace?sortBy=price-asc&page=2')
      expect(cards()).toHaveLength(available.length)
      expect(shownStatus()).toHaveTextContent(
        `Wyświetlono wszystkie: ${formatOfferCount(available.length)}`,
      )
      expect(resultCount()).toHaveTextContent(formatOfferCount(available.length))
      // The button disappears at the end – focus must land on the content, not on <body>.
      expect(loadMoreButton()).not.toBeInTheDocument()
      expect(within(cards()[FIRST_PAGE]).getByRole('link')).toHaveFocus()
    })

    it('leaves the focus on the sort order changed while the next page downloads', async () => {
      const many = Array.from({ length: 50 }, (_, i) => ({ ...available[0], id: `many-${i}` }))
      const { catalog } = renderMarketplace('/marketplace?page=2', many)
      await waitFor(() => expect(cards()).toHaveLength(40))
      catalog.page.mockReturnValueOnce(new Promise(() => {}))
      fireEvent.click(loadMoreButton()!)

      const sort = screen.getByRole('combobox', { name: 'Sortuj' })
      sort.focus()
      // The new results have not come yet, so there is nothing below to go on with.
      catalog.first.mockReturnValueOnce(() => {})
      fireEvent.change(sort, { target: { value: 'price-desc' } })

      expect(location()).toBe('/marketplace?sortBy=price-desc')
      expect(sort).toHaveFocus()
    })

    it('restores the loaded pages from a shared link', async () => {
      renderMarketplace('/marketplace?page=2')

      await waitFor(() => expect(cards()).toHaveLength(available.length))
      expect(loadMoreButton()).not.toBeInTheDocument()
    })

    it('goes back to the first page with the browser Back button', async () => {
      renderMarketplace()

      fireEvent.click(loadMoreButton()!)
      await waitFor(() => expect(cards()).toHaveLength(available.length))
      fireEvent.click(screen.getByRole('button', { name: 'test: wstecz' }))

      expect(location()).toBe('/marketplace')
      expect(cards()).toHaveLength(FIRST_PAGE)
    })

    describe('starts again from the first page', () => {
      // Every case starts with all 24 cards loaded, so a reset is visible as 24 → ≤ 20.
      const startLoaded = async () => {
        renderMarketplace('/marketplace?page=2')
        await waitFor(() => expect(cards()).toHaveLength(available.length))
      }

      it('when the sort order changes', async () => {
        await startLoaded()

        fireEvent.change(screen.getByRole('combobox', { name: 'Sortuj' }), {
          target: { value: 'price-desc' },
        })

        expect(location()).toBe('/marketplace?sortBy=price-desc')
        expect(cards()).toHaveLength(FIRST_PAGE)
      })

      it('when the search query changes', async () => {
        await startLoaded()

        search('a')

        const hits = available.filter((l) => l.title.toLocaleLowerCase('pl-PL').includes('a'))
        expect(location()).toBe('/marketplace?query=a')
        expect(cards()).toHaveLength(Math.min(hits.length, MARKETPLACE_PAGE_SIZE))
      })

      it('when a filter changes', async () => {
        await startLoaded()

        fireEvent.click(
          within(screen.getByRole('complementary', { name: 'Filtry' })).getByRole('radio', {
            name: 'Moda',
          }),
        )

        const fashion = available.filter((l) => l.category === 'fashion')
        expect(location()).toBe('/marketplace?category=fashion')
        expect(cards()).toHaveLength(Math.min(fashion.length, MARKETPLACE_PAGE_SIZE))
      })
    })

    it('goes on with a search that stopped at the reading limit (Issue #84)', async () => {
      const { catalog } = renderMarketplace('/marketplace?query=lampa', null)
      const [, , onNext] = catalog.first.mock.calls[0]
      const lamp = available.find((l) => /lampa/i.test(l.title))!
      catalog.page
        .mockResolvedValueOnce({ listings: [], nextCursor: cursorAt(lamp) })
        .mockResolvedValueOnce({ listings: [], nextCursor: cursorAt(lamp) })
        .mockResolvedValueOnce({ listings: [lamp], nextCursor: null })
      act(() => onNext({ listings: [], readIds: [lamp.id], cursor: cursorAt(lamp), fromCache: false }))

      const goOn = () => screen.getByRole('button', { name: 'Szukaj dalej' })
      await waitFor(() => expect(goOn()).toBeInTheDocument())
      // Not everything was checked: this is not "no results".
      expect(screen.queryByRole('heading', { name: 'Brak wyników' })).not.toBeInTheDocument()
      expect(screen.getByText(/na razie nic nie pasuje/)).toHaveAttribute('role', 'status')
      expect(resultCount()).toHaveTextContent('Sprawdzono część ogłoszeń dla „lampa”')

      goOn().focus()
      fireEvent.click(goOn())
      await waitFor(() => expect(goOn()).toHaveAttribute('aria-disabled', 'false'))
      expect(goOn()).toHaveFocus()

      fireEvent.click(goOn())
      await waitFor(() => expect(cards()).toHaveLength(1))
      expect(within(cards()[0]).getByRole('link')).toHaveFocus()
      expect(location()).toBe('/marketplace?query=lampa')
    })

    it('says "Brak wyników" once everything was checked, with the focus on the results', async () => {
      const { catalog } = renderMarketplace('/marketplace?query=lampa', null)
      const [, , onNext] = catalog.first.mock.calls[0]
      catalog.page
        .mockResolvedValueOnce({ listings: [], nextCursor: cursorAt(available[0]) })
        .mockResolvedValueOnce({ listings: [], nextCursor: null })
      act(() => onNext({ listings: [], readIds: [available[0].id], cursor: cursorAt(available[0]), fromCache: false }))

      fireEvent.click(await screen.findByRole('button', { name: 'Szukaj dalej' }))

      expect(await screen.findByRole('heading', { name: 'Brak wyników' })).toBeInTheDocument()
      expect(results()).toHaveFocus()
    })

    it('keeps the cards when the next page fails, and tries again', async () => {
      const { catalog } = renderMarketplace()
      catalog.page.mockRejectedValueOnce(new ListingError('Brak sieci.', 'unavailable'))

      fireEvent.click(loadMoreButton()!)

      expect(await screen.findByRole('alert')).toHaveTextContent('Brak sieci.')
      expect(cards().length).toBeGreaterThanOrEqual(FIRST_PAGE)
      fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }))
      await waitFor(() => expect(cards()).toHaveLength(available.length))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('has no pagination footer when the results fit on one page', () => {
      renderMarketplace('/marketplace?category=electronics')

      expect(loadMoreButton()).not.toBeInTheDocument()
      expect(shownStatus()).toBeUndefined()
    })

    it('has no pagination footer while loading', () => {
      renderMarketplace('/marketplace', null)

      expect(loadMoreButton()).not.toBeInTheDocument()
    })
  })
})

/** Matches how `ProductCard` prints a price (non-breaking space before "zł"). */
function formatPriceText(amount: number) {
  return new Intl.NumberFormat('pl-PL', {
    style: 'currency',
    currency: 'PLN',
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount)
}
