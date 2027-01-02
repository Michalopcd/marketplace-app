import { formatOfferCount } from '../../utils/formatting'
import { Button } from '../ui/Button'
import { LOAD_MORE } from './marketplaceContent'

interface LoadMoreProps {
  shownCount: number
  hasMore: boolean
  isLoading: boolean
  /** The search stopped at the reading limit: some listings have not been checked yet. */
  isPaused: boolean
  isSearch: boolean
  error: string | null
  onLoadMore: () => void
}

function message({ shownCount, hasMore, isLoading, isPaused, isSearch }: LoadMoreProps): string {
  if (isLoading) return LOAD_MORE.loading
  if (isPaused && isSearch) {
    return shownCount === 0
      ? LOAD_MORE.nothingYet
      : `Wyświetlono: ${formatOfferCount(shownCount)}. ${LOAD_MORE.notAllChecked}`
  }
  return hasMore
    ? `Wyświetlono: ${formatOfferCount(shownCount)}`
    : `Wyświetlono wszystkie: ${formatOfferCount(shownCount)}`
}

/**
 * Footer under the results: how many offers are shown and the button for more. The total is
 * not known: counting it would mean reading the whole collection (Issue #84).
 */
export function LoadMore(props: LoadMoreProps) {
  const { hasMore, isLoading, isPaused, isSearch, error, onLoadMore } = props

  return (
    <div className="mt-9 flex flex-col items-center gap-3.5 text-center md:mt-12">
      {/* Always mounted, so each change is announced; an error speaks for itself. */}
      <p role="status" className="max-w-md text-[13px] text-muted">
        {error === null && message(props)}
      </p>
      {error !== null && (
        <p role="alert" className="max-w-md text-[13px] text-danger">
          {error}
        </p>
      )}
      {(hasMore || error !== null) && (
        <Button
          variant="secondary"
          onClick={onLoadMore}
          // Not `disabled`: the button keeps the keyboard focus while the page loads.
          aria-disabled={isLoading}
          className="mt-1.5 w-full aria-disabled:cursor-wait aria-disabled:opacity-60 sm:w-auto sm:min-w-55"
        >
          {error !== null ? LOAD_MORE.retry : isPaused && isSearch ? LOAD_MORE.searchOn : LOAD_MORE.action}
        </Button>
      )}
    </div>
  )
}
