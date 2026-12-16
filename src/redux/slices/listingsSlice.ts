import { createSelector, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { Listing, ListingId } from '../../types/listing'
import {
  CATEGORY_ENTRIES,
  matchesCategoryFilter,
  type CategoryEntry,
} from '../../utils/categories'

export type RequestStatus = 'idle' | 'loading' | 'succeeded' | 'failed'

/**
 * Listings from Firestore, kept current by one real-time listener (Issue #54,
 * decision D3: no sample data in the app). `items` is the single source of
 * truth for HOME, MARKETPLACE, PRODUCT DETAILS and the owner pages.
 */
export interface ListingsState {
  items: Listing[]
  status: RequestStatus
  error: string | null
  /** The last snapshot came from the local cache (e.g. offline): it may be out of date. */
  isFromCache: boolean
  /** The listener whose results the store accepts; results of any other are ignored. */
  subscriptionId: string | null
  /** Bumped by "Spróbuj ponownie" so the listener hook subscribes again. */
  retryCount: number
  /**
   * A page that shows listings has been opened: from then on the listener runs.
   * Pages without listings (e.g. LOGIN) never open a Firestore connection.
   */
  isListenerNeeded: boolean
}

export const initialListingsState: ListingsState = {
  items: [],
  status: 'idle',
  error: null,
  isFromCache: false,
  subscriptionId: null,
  retryCount: 0,
  isListenerNeeded: false,
}

export const FETCH_LISTINGS_ERROR = 'Nie udało się pobrać ogłoszeń.'

/** Shown instead of an empty catalogue when only the (empty) local cache answered. */
export const LISTINGS_OFFLINE_ERROR =
  'Brak połączenia z serwerem. Sprawdź połączenie z internetem i spróbuj ponownie.'

/* Selectors are typed against the slice so the slice doesn't import the store (no cycles). */
interface StateWithListings {
  listings: ListingsState
}

interface SnapshotPayload {
  subscriptionId: string
  listings: Listing[]
  fromCache: boolean
}

interface FailurePayload {
  subscriptionId: string
  error: string
}

const listingsSlice = createSlice({
  name: 'listings',
  initialState: initialListingsState,
  reducers: {
    listingsSubscriptionStarted(state, action: PayloadAction<string>) {
      state.subscriptionId = action.payload
      state.status = 'loading'
      state.error = null
    },
    listingsSnapshotReceived(state, action: PayloadAction<SnapshotPayload>) {
      // A late delivery from a listener that was already replaced or stopped.
      if (action.payload.subscriptionId !== state.subscriptionId) return
      state.items = action.payload.listings
      state.isFromCache = action.payload.fromCache
      state.status = 'succeeded'
      state.error = null
    },
    listingsSubscriptionFailed(state, action: PayloadAction<FailurePayload>) {
      if (action.payload.subscriptionId !== state.subscriptionId) return
      // The listener has ended: the data it left would no longer update, so it is
      // dropped rather than shown as current.
      state.items = []
      state.isFromCache = false
      state.status = 'failed'
      state.error = action.payload.error || FETCH_LISTINGS_ERROR
    },
    listingsSubscriptionStopped(state, action: PayloadAction<string>) {
      if (action.payload === state.subscriptionId) state.subscriptionId = null
    },
    listingsRetryRequested(state) {
      state.retryCount += 1
    },
    listingsListenerNeeded(state) {
      state.isListenerNeeded = true
    },
    /**
     * A listing saved by this user (create/edit, Issue #39/#40), shown at once;
     * the listener's next snapshot then confirms it.
     */
    listingUpserted(state, action: PayloadAction<Listing>) {
      const index = state.items.findIndex((listing) => listing.id === action.payload.id)
      if (index === -1) state.items.push(action.payload)
      else state.items[index] = action.payload
    },
    listingRemoved(state, action: PayloadAction<ListingId>) {
      state.items = state.items.filter((listing) => listing.id !== action.payload)
    },
    /**
     * A status change on the copy in the store, whatever else changed there
     * while the request ran (e.g. a saved edit). A listing removed meanwhile
     * stays removed.
     */
    listingSoldChanged(
      state,
      action: PayloadAction<{ id: ListingId; isSold: boolean; updatedAt: string }>,
    ) {
      const listing = state.items.find((item) => item.id === action.payload.id)
      if (!listing) return
      listing.isSold = action.payload.isSold
      listing.updatedAt = action.payload.updatedAt
    },
  },
})

export const {
  listingsSubscriptionStarted,
  listingsSnapshotReceived,
  listingsSubscriptionFailed,
  listingsSubscriptionStopped,
  listingsRetryRequested,
  listingsListenerNeeded,
  listingUpserted,
  listingRemoved,
  listingSoldChanged,
} = listingsSlice.actions
export const listingsReducer = listingsSlice.reducer

export const selectListings = (state: StateWithListings) => state.listings.items
export const selectListingsStatus = (state: StateWithListings) =>
  state.listings.status
export const selectListingsError = (state: StateWithListings) =>
  state.listings.error
export const selectListingsIsFromCache = (state: StateWithListings) =>
  state.listings.isFromCache
export const selectListingsRetryCount = (state: StateWithListings) =>
  state.listings.retryCount
export const selectIsListingsListenerNeeded = (state: StateWithListings) =>
  state.listings.isListenerNeeded

export const selectAvailableListings = createSelector(
  [selectListings],
  (items) => items.filter((listing) => !listing.isSold),
)

/** Available listings, newest first (ISO dates sort lexicographically). */
export const selectNewestAvailableListings = createSelector(
  [selectAvailableListings],
  (items) => [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
)

export interface CategorySummary extends CategoryEntry {
  /** Available listings in the category. */
  count: number
}

/** Category entries (with their representative cover photos) plus live offer counts. */
export const selectCategorySummaries = createSelector(
  [selectAvailableListings],
  (items): CategorySummary[] =>
    CATEGORY_ENTRIES.map((entry) => ({
      ...entry,
      count: items.filter((listing) =>
        matchesCategoryFilter(listing, entry.filter),
      ).length,
    })),
)

export const selectListingById = (state: StateWithListings, id: ListingId) =>
  state.listings.items.find((listing) => listing.id === id) ?? null

/**
 * Former name from Issue #40, when the store also held sample listings. Since D3
 * every listing comes from Firestore, so it equals `selectListingById`; kept for
 * the Sprint 4 tests that use it.
 */
export const selectFirestoreListing = selectListingById
