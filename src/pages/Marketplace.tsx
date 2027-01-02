import { useEffect, useRef, useState } from 'react'
import { SearchIcon } from '../components/icons/icons'
import { Filters } from '../components/marketplace/Filters'
import { FiltersDrawer } from '../components/marketplace/FiltersDrawer'
import { FiltersSidebar } from '../components/marketplace/FiltersSidebar'
import { LoadMore } from '../components/marketplace/LoadMore'
import { MarketplaceHeader } from '../components/marketplace/MarketplaceHeader'
import {
  MARKETPLACE,
  noResultsDescription,
  resultsSummary,
} from '../components/marketplace/marketplaceContent'
import type { SearchBarHandle } from '../components/marketplace/SearchBar'
import { SortSelect } from '../components/marketplace/SortSelect'
import { ProductGrid } from '../components/product/ProductGrid'
import { Button } from '../components/ui/Button'
import { ButtonLink } from '../components/ui/ButtonLink'
import { Container } from '../components/ui/Container'
import { EmptyState } from '../components/ui/EmptyState'
import { useMarketplaceListings } from '../hooks/useMarketplaceListings'
import { MARKETPLACE_PAGE_SIZE } from '../utils/constants'
import { DEFAULT_LISTING_FILTERS } from '../utils/listingFilters'
import { serializeListingFilters } from '../utils/listingFiltersParams'
import { getMarketplaceHeading } from '../utils/marketplaceHeading'
import { PATHS } from '../utils/paths'

const RESULTS_HEADING_ID = 'marketplace-results-heading'

/**
 * MARKETPLACE: available listings with search (#11), filters and sorting (#12) and
 * "load more" pagination (#13), downloaded page by page (#84). All criteria and the number of
 * pages live in the URL (Issue #10); this page only wires them to the UI.
 */
export function Marketplace() {
  const {
    listings,
    isLoading,
    error,
    isStale,
    retry,
    filters,
    setFilters,
    resetFilters,
    activeFilterCount,
    hasActiveCriteria,
    hasMore,
    isLoadingMore,
    isPaused,
    loadMoreError,
    loadMore,
  } = useMarketplaceListings()
  const searchRef = useRef<SearchBarHandle>(null)
  // Bumped on every reset so price drafts the URL never held (e.g. invalid ones) are dropped too.
  const [resetKey, setResetKey] = useState(0)

  const clearFilters = () => {
    resetFilters()
    setResetKey((key) => key + 1)
  }

  const resetSearchAndFilters = () => {
    setFilters(DEFAULT_LISTING_FILTERS)
    setResetKey((key) => key + 1)
    // The reset button unmounts with the empty state – keep focus in a useful place.
    searchRef.current?.focus()
  }

  const resultsRef = useRef<HTMLElement>(null)
  const criteria = serializeListingFilters(filters).toString()
  // The first card "Załaduj więcej" will add to these results, until the focus has moved there.
  const pendingFocus = useRef<{ index: number; criteria: string } | null>(null)

  const showMore = () => {
    if (isLoadingMore) return
    pendingFocus.current = { index: listings.length, criteria }
    loadMore()
  }

  // Keyboard and screen-reader users continue from the first new card. It also keeps
  // focus off <body> when the button disappears after the last page.
  useEffect(() => {
    if (pendingFocus.current === null) return
    const { index } = pendingFocus.current
    if (pendingFocus.current.criteria !== criteria) {
      // Other results since then: the focus stays on the filter that was changed.
      pendingFocus.current = null
    } else if (listings.length > index) {
      pendingFocus.current = null
      const firstNewCard = resultsRef.current?.querySelectorAll('ul > li').item(index)
      firstNewCard?.querySelector<HTMLAnchorElement>('a[href]')?.focus()
    } else if (!isLoadingMore) {
      pendingFocus.current = null
      // Nothing new: the button keeps the focus, unless this was the end and it is gone.
      if (!hasMore) resultsRef.current?.focus()
    }
  }, [criteria, listings.length, isLoadingMore, hasMore])

  const isSettled = !isLoading && !error
  const isComplete = !hasMore && !isLoadingMore && loadMoreError === null
  const hasNothingYet = isSettled && listings.length === 0
  // Nothing matches the search or filters (vs. an empty catalogue).
  const hasNoMatches = hasNothingYet && isComplete && hasActiveCriteria

  return (
    <>
      <MarketplaceHeader
        title={getMarketplaceHeading(filters)}
        query={filters.query}
        onSearch={(query) => setFilters({ query })}
        summary={isSettled ? resultsSummary(listings.length, isComplete, filters.sortBy) : null}
        searchRef={searchRef}
      />

      <div className="bg-cream pt-7 pb-[62px] md:pt-12 md:pb-[94px]">
        <Container className="lg:grid lg:grid-cols-[248px_minmax(0,1fr)] lg:items-start lg:gap-12">
          <FiltersSidebar
            filters={filters}
            activeFilterCount={activeFilterCount}
            onChange={setFilters}
            onReset={clearFilters}
            resetKey={resetKey}
            className="max-lg:hidden"
          />

          <div className="min-w-0">
            <div className="mb-5 flex items-center justify-between gap-3 lg:mb-6 lg:justify-end">
              <FiltersDrawer
                activeFilterCount={activeFilterCount}
                resultCount={isSettled && isComplete ? listings.length : null}
                onReset={clearFilters}
              >
                <Filters filters={filters} onChange={setFilters} resetKey={resetKey} />
              </FiltersDrawer>
              <SortSelect
                value={filters.sortBy}
                onChange={(sortBy) => setFilters({ sortBy })}
              />
            </div>

            <section
              ref={resultsRef}
              aria-labelledby={RESULTS_HEADING_ID}
              tabIndex={-1}
              className="focus:outline-none"
            >
              <h2 id={RESULTS_HEADING_ID} className="sr-only">
                {MARKETPLACE.resultsHeading}
              </h2>

              {hasNoMatches ? (
                <EmptyState
                  compact
                  headingLevel="h3"
                  icon={<SearchIcon size={30} />}
                  title={MARKETPLACE.noResultsTitle}
                  description={noResultsDescription(filters.query)}
                  action={
                    <Button variant="secondary" onClick={resetSearchAndFilters}>
                      {MARKETPLACE.resetAction}
                    </Button>
                  }
                />
              ) : hasNothingYet && !isComplete ? null : (
                <ProductGrid
                  withSidebar
                  withFavorites
                  listings={listings}
                  isLoading={isLoading}
                  error={error}
                  isStale={isStale}
                  onRetry={retry}
                  emptyTitle={MARKETPLACE.emptyTitle}
                  emptyDescription={MARKETPLACE.emptyDescription}
                  emptyAction={
                    <ButtonLink to={PATHS.createListing} variant="secondary">
                      {MARKETPLACE.emptyAction}
                    </ButtonLink>
                  }
                />
              )}

              {/* Results on one page need no footer. */}
              {isSettled && (!isComplete || listings.length > MARKETPLACE_PAGE_SIZE) && (
                <LoadMore
                  shownCount={listings.length}
                  hasMore={hasMore}
                  isLoading={isLoadingMore}
                  isPaused={isPaused}
                  isSearch={filters.query !== ''}
                  error={loadMoreError}
                  onLoadMore={showMore}
                />
              )}
            </section>
          </div>
        </Container>
      </div>
    </>
  )
}
