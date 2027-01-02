import { useSearchParams } from 'react-router'
import { parsePageParam } from '../utils/pagination'

export const PAGE_PARAM = 'page'

/**
 * How many pages of results are shown, kept in the URL (`?page=`), so a refresh or a shared
 * link keeps them and Back undoes the last "load more".
 *
 * Filter, search and sort changes reset it on their own: `useListingFilters`
 * writes only filter keys to the URL (Issue #10), which drops `page`.
 */
export function usePageParam(): { page: number; showNextPage: () => void } {
  const [searchParams, setSearchParams] = useSearchParams()
  const page = parsePageParam(searchParams.get(PAGE_PARAM))

  const showNextPage = () => {
    const next = new URLSearchParams(searchParams)
    next.set(PAGE_PARAM, String(page + 1))
    setSearchParams(next)
  }

  return { page, showNextPage }
}
