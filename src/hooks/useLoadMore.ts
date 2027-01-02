import { MARKETPLACE_PAGE_SIZE } from '../utils/constants'
import { paginate, type PaginationResult } from '../utils/pagination'
import { usePageParam } from './usePageParam'

export interface LoadMore<T> extends PaginationResult<T> {
  /** Loads the next page: `?page=N+1`, keeping the other parameters (new history entry). */
  loadMore: () => void
}

/**
 * "Load more" for a list that is already in memory ("Moje ogłoszenia"); the page is in the URL.
 * MARKETPLACE downloads its pages instead: `useMarketplaceListings`.
 */
export function useLoadMore<T>(
  items: readonly T[],
  pageSize: number = MARKETPLACE_PAGE_SIZE,
): LoadMore<T> {
  const { page, showNextPage } = usePageParam()
  const result = paginate(items, page, pageSize)

  const loadMore = () => {
    if (result.hasMore) showNextPage()
  }

  return { ...result, loadMore }
}
