import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { ListingsCursor } from '../../services/listingsService'
import type { Listing, ListingId, SortOption } from '../../types/listing'
import { isPastCursor } from '../../utils/listingFilters'

export const FETCH_LISTINGS_ERROR = 'Nie udało się pobrać ogłoszeń.'

/** Shown instead of an empty catalogue when only the (empty) local cache answered. */
export const LISTINGS_OFFLINE_ERROR =
  'Brak połączenia z serwerem. Sprawdź połączenie z internetem i spróbuj ponownie.'

/** How many results stay in memory, so Back shows them at once and at the same scroll position. */
export const MAX_KEPT_RESULTS = 5

/** Pages downloaded in a row without a click; only an address like `?page=1000` needs more. */
export const MAX_UNATTENDED_BATCHES = 10

/**
 * The listings of one set of filters (Issue #84): a live first page, then pages downloaded once.
 * Only ids are kept here; the listings themselves are in `known`, so an edit or a sale shows
 * in every view, and no listing can appear twice.
 */
export interface ListingResults {
  ids: ListingId[]
  /** The part of `ids` that came with the last answer of the live first page. */
  liveIds: ListingId[]
  /** All documents of that answer, also those a search left out. */
  liveReadIds: ListingId[]
  /** Where the next page starts; `null` when everything has been downloaded. */
  cursor: ListingsCursor | null
  status: 'loading' | 'succeeded' | 'failed'
  error: string | null
  /** The first page came from the local cache (no connection): it may be out of date. */
  isFromCache: boolean
  /** The listener whose answers count; those of any other are ignored. */
  subscriptionId: string | null
  /** The next page being downloaded; an answer to any other download is ignored. */
  batchId: string | null
  batchError: string | null
  /** At least one page after the live one has been downloaded. */
  hasBatches: boolean
  unattendedBatches: number
  /** Stopped before enough listings were found; goes on when the user asks. */
  isPaused: boolean
}

export interface ListingResultsState {
  known: Record<ListingId, Listing>
  results: Record<string, ListingResults>
  /** Keys of `results`, the last opened at the end. */
  recentKeys: string[]
}

export const initialListingResultsState: ListingResultsState = {
  known: {},
  results: {},
  recentKeys: [],
}

const newResults = (): ListingResults => ({
  ids: [],
  liveIds: [],
  liveReadIds: [],
  cursor: null,
  status: 'loading',
  error: null,
  isFromCache: false,
  subscriptionId: null,
  batchId: null,
  batchError: null,
  hasBatches: false,
  unattendedBatches: 0,
  isPaused: false,
})

interface FirstPage {
  key: string
  subscriptionId: string
  sortBy: SortOption
  listings: Listing[]
  readIds: ListingId[]
  cursor: ListingsCursor | null
  fromCache: boolean
}

interface Batch {
  key: string
  batchId: string
  /** How many listings were asked for. */
  requested: number
  listings: Listing[]
  nextCursor: ListingsCursor | null
}

const idsOf = (listings: readonly Listing[]) => listings.map(({ id }) => id)

function remember(state: ListingResultsState, listings: readonly Listing[]) {
  for (const listing of listings) state.known[listing.id] = listing
}

/**
 * A new live first page over results that already have later pages. A listing that left the
 * live page was either pushed down by a newer one (it stays) or sold, deleted or changed.
 */
function mergeFirstPage(state: ListingResultsState, results: ListingResults, page: FirstPage) {
  const live = new Set(idsOf(page.listings))
  const isConnected = results.liveReadIds.some((id) => page.readIds.includes(id))
  const hasLaterPages = results.hasBatches || results.batchId !== null

  // Everything fits on the first page, or so much is new that listings between the
  // first page and the later ones could be missing: start again from the first page.
  if (!hasLaterPages || page.cursor === null || !isConnected) {
    results.ids = [...live]
    results.cursor = page.cursor
    results.batchId = null
    results.batchError = null
    results.hasBatches = false
    results.isPaused = false
    return
  }

  const { cursor, sortBy } = page
  const gone = new Set(
    results.liveIds.filter((id) => {
      const listing = state.known[id]
      return !live.has(id) && (listing === undefined || !isPastCursor(listing, cursor, sortBy))
    }),
  )
  results.ids = [...new Set([...live, ...results.ids.filter((id) => !gone.has(id))])]
}

const listingResultsSlice = createSlice({
  name: 'listingResults',
  initialState: initialListingResultsState,
  reducers: {
    firstPageRequested(state, action: PayloadAction<{ key: string; subscriptionId: string }>) {
      const { key, subscriptionId } = action.payload
      const results = (state.results[key] ??= newResults())
      results.subscriptionId = subscriptionId
      results.error = null
      if (results.status === 'failed') results.status = 'loading'

      state.recentKeys = [...state.recentKeys.filter((other) => other !== key), key]
      for (const old of state.recentKeys.splice(0, state.recentKeys.length - MAX_KEPT_RESULTS)) {
        delete state.results[old]
      }
    },
    /** A page shows these results again while their listener still runs: they are the last to be forgotten. */
    resultsReopened(state, { payload: key }: PayloadAction<string>) {
      if (!state.results[key]) return
      state.recentKeys = [...state.recentKeys.filter((other) => other !== key), key]
    },
    firstPageReceived(state, action: PayloadAction<FirstPage>) {
      const page = action.payload
      const results = state.results[page.key]
      if (results?.subscriptionId !== page.subscriptionId) return

      results.isFromCache = page.fromCache
      results.error = null
      // Without a connection the cache may hold only a part: it never replaces what is shown.
      const isShown = results.status === 'succeeded' && results.ids.length > 0
      if (!page.fromCache || !isShown) {
        mergeFirstPage(state, results, page)
        results.liveIds = idsOf(page.listings)
        results.liveReadIds = page.readIds
      }
      results.status = 'succeeded'
      remember(state, page.listings)
    },
    firstPageFailed(state, action: PayloadAction<{ key: string; subscriptionId: string; error: string }>) {
      const { key, subscriptionId, error } = action.payload
      if (state.results[key]?.subscriptionId !== subscriptionId) return
      // The listener has ended: its listings would no longer update, so they are not shown as current.
      state.results[key] = { ...newResults(), status: 'failed', error: error || FETCH_LISTINGS_ERROR }
    },
    firstPageStopped(state, action: PayloadAction<{ key: string; subscriptionId: string }>) {
      const results = state.results[action.payload.key]
      if (results?.subscriptionId === action.payload.subscriptionId) results.subscriptionId = null
    },
    /** One download at a time: while one runs, another is refused. */
    batchStarted(state, action: PayloadAction<{ key: string; batchId: string }>) {
      const results = state.results[action.payload.key]
      if (results?.batchId === null) results.batchId = action.payload.batchId
    },
    batchReceived(state, action: PayloadAction<Batch>) {
      const { key, batchId, requested, listings, nextCursor } = action.payload
      const results = state.results[key]
      if (results?.batchId !== batchId) return
      results.ids = [...new Set([...results.ids, ...idsOf(listings)])]
      results.cursor = nextCursor
      results.batchId = null
      results.hasBatches = true
      results.unattendedBatches += 1
      results.isPaused =
        nextCursor !== null &&
        (listings.length < requested || results.unattendedBatches >= MAX_UNATTENDED_BATCHES)
      remember(state, listings)
    },
    batchFailed(state, action: PayloadAction<{ key: string; batchId: string; error: string }>) {
      const results = state.results[action.payload.key]
      if (results?.batchId !== action.payload.batchId) return
      results.batchId = null
      results.batchError = action.payload.error || FETCH_LISTINGS_ERROR
    },
    /** The user asked for more: goes on after a pause or an error. */
    resultsContinued(state, action: PayloadAction<string>) {
      const results = state.results[action.payload]
      if (!results) return
      results.isPaused = false
      results.batchError = null
      results.unattendedBatches = 0
    },
    /** The current copy of a listing: opened on its own page, or saved by this user. */
    listingUpserted(state, action: PayloadAction<Listing>) {
      remember(state, [action.payload])
    },
    /** Current copies of several listings (FAVORITES). */
    listingsReceived(state, action: PayloadAction<Listing[]>) {
      remember(state, action.payload)
    },
    /** The listing was deleted here, or the server says it does not exist (any more). */
    listingRemoved(state, action: PayloadAction<ListingId>) {
      delete state.known[action.payload]
    },
    /**
     * A status change on the copy in the store, whatever else changed there while the request
     * ran (e.g. a saved edit). A listing removed meanwhile stays removed.
     */
    listingSoldChanged(
      state,
      action: PayloadAction<{ id: ListingId; isSold: boolean; updatedAt: string }>,
    ) {
      const { id, isSold, updatedAt } = action.payload
      if (state.known[id]) Object.assign(state.known[id], { isSold, updatedAt })
    },
  },
})

export const {
  firstPageRequested,
  resultsReopened,
  firstPageReceived,
  firstPageFailed,
  firstPageStopped,
  batchStarted,
  batchReceived,
  batchFailed,
  resultsContinued,
  listingUpserted,
  listingsReceived,
  listingRemoved,
  listingSoldChanged,
} = listingResultsSlice.actions
export const listingResultsReducer = listingResultsSlice.reducer

interface StateWithResults {
  listingResults: ListingResultsState
}

export const selectKnownListings = (state: StateWithResults) => state.listingResults.known
export const selectKnownListing = (state: StateWithResults, id: ListingId): Listing | null =>
  state.listingResults.known[id] ?? null
export const selectResults = (state: StateWithResults, key: string): ListingResults | undefined =>
  state.listingResults.results[key]
