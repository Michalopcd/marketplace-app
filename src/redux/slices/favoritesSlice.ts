import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { addFavorite, removeFavorite } from '../../services/favoritesService'
import type { ListingId } from '../../types/listing'
import type { UserId } from '../../types/user'
import { authStateChanged, logoutUser, type AuthState } from './authSlice'

/**
 * Favorite listings (Issue #14), kept in Firestore for signed-in users (Issue #58).
 *
 * `serverIds` is what the listener last delivered; `pending` holds the writes in
 * flight (listing → wanted state). The shown `ids` are `serverIds` with `pending`
 * applied, so a late snapshot never undoes an optimistic change, a failure rolls
 * back to the Firestore state, and once nothing is pending `ids` equal Firestore.
 * Everything belongs to `uid`: actions of another account are ignored, and a
 * sign-out or an account change clears it all.
 */
export type FavoritesStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface FavoritesState {
  ids: ListingId[]
  serverIds: ListingId[]
  pending: Record<ListingId, boolean>
  uid: UserId | null
  status: FavoritesStatus
  error: string | null
  /** The listing whose last save failed (its button shows the error). */
  failedId: ListingId | null
  subscriptionId: string | null
  /** "Spróbuj ponownie" bumps it, so the sync hook subscribes again. */
  retryCount: number
}

export const initialFavoritesState: FavoritesState = {
  ids: [],
  serverIds: [],
  pending: {},
  uid: null,
  status: 'idle',
  error: null,
  failedId: null,
  subscriptionId: null,
  retryCount: 0,
}

function applyPending(serverIds: ListingId[], pending: Record<ListingId, boolean>): ListingId[] {
  const shown = serverIds.filter((id) => pending[id] !== false)
  // A new favorite is the newest one (D5: newest first).
  const added = Object.keys(pending).filter((id) => pending[id] && !shown.includes(id))
  return [...added, ...shown]
}

interface WritePayload {
  uid: UserId
  listingId: ListingId
  add: boolean
}

const favoritesSlice = createSlice({
  name: 'favorites',
  initialState: initialFavoritesState,
  reducers: {
    /** Session-only toggle (Issue #14), kept for API compatibility (D4). */
    toggleFavorite(state, action: PayloadAction<ListingId>) {
      const id = action.payload
      state.ids = state.ids.includes(id)
        ? state.ids.filter((favoriteId) => favoriteId !== id)
        : [...state.ids, id]
    },

    favoritesSubscriptionStarted(state, action: PayloadAction<{ uid: UserId; subscriptionId: string }>) {
      const { uid, subscriptionId } = action.payload
      // Another account: nothing of the previous one may stay.
      if (state.uid !== uid) Object.assign(state, initialFavoritesState, { retryCount: state.retryCount })
      state.uid = uid
      state.subscriptionId = subscriptionId
      state.status = 'loading'
      state.error = null
    },

    favoritesReceived(
      state,
      action: PayloadAction<{ subscriptionId: string; ids: ListingId[]; fromCache: boolean }>,
    ) {
      if (action.payload.subscriptionId !== state.subscriptionId) return
      state.serverIds = action.payload.ids
      state.ids = applyPending(state.serverIds, state.pending)
      state.status = 'ready'
      state.error = null
    },

    favoritesSubscriptionFailed(state, action: PayloadAction<{ subscriptionId: string; error: string }>) {
      if (action.payload.subscriptionId !== state.subscriptionId) return
      state.status = 'error'
      state.error = action.payload.error
    },

    favoritesSubscriptionStopped(state, action: PayloadAction<string>) {
      if (action.payload === state.subscriptionId) state.subscriptionId = null
    },

    favoritesSyncRetried(state) {
      state.retryCount += 1
    },

    favoritesCleared(state) {
      Object.assign(state, initialFavoritesState, { retryCount: state.retryCount })
    },

    favoriteWriteStarted(state, action: PayloadAction<WritePayload>) {
      const { uid, listingId, add } = action.payload
      if (state.uid !== uid) return
      state.pending[listingId] = add
      if (state.failedId === listingId) state.failedId = null
      state.ids = applyPending(state.serverIds, state.pending)
    },

    favoriteWriteSucceeded(state, action: PayloadAction<WritePayload>) {
      const { uid, listingId, add } = action.payload
      if (state.uid !== uid) return
      delete state.pending[listingId]
      // The server accepted it; the next snapshot confirms it (or reports a later change).
      const without = state.serverIds.filter((id) => id !== listingId)
      state.serverIds = add ? [listingId, ...without] : without
      state.ids = applyPending(state.serverIds, state.pending)
    },

    favoriteWriteFailed(state, action: PayloadAction<Omit<WritePayload, 'add'>>) {
      const { uid, listingId } = action.payload
      if (state.uid !== uid) return
      delete state.pending[listingId]
      state.failedId = listingId
      state.ids = applyPending(state.serverIds, state.pending)
    },
  },
  extraReducers: (builder) => {
    const clear = (state: FavoritesState) => {
      Object.assign(state, initialFavoritesState, { retryCount: state.retryCount })
    }
    builder
      .addCase(logoutUser.fulfilled, clear)
      .addCase(authStateChanged, (state, action) => {
        if (action.payload?.uid !== state.uid) clear(state)
      })
  },
})

export const {
  toggleFavorite,
  favoritesSubscriptionStarted,
  favoritesReceived,
  favoritesSubscriptionFailed,
  favoritesSubscriptionStopped,
  favoritesSyncRetried,
  favoritesCleared,
} = favoritesSlice.actions
const { favoriteWriteStarted, favoriteWriteSucceeded, favoriteWriteFailed } = favoritesSlice.actions
export const favoritesReducer = favoritesSlice.reducer

/* Typed against the slices so it doesn't import the store (no cycles), as in listingsSlice. */
interface StateWithFavorites {
  favorites: FavoritesState
}

interface StateForToggle extends StateWithFavorites {
  auth: AuthState
}

/**
 * Adds or removes a favorite in Firestore (D1): the change shows at once, is
 * saved for the account that clicked, and rolls back on failure. While a
 * listing is saving, more clicks on it are ignored, so no opposite writes race.
 * Snapshots arrive in order and include acknowledged writes, so a snapshot after
 * a save is the Firestore truth (e.g. a removal on another device).
 */
export const toggleFavoriteRemote = createAsyncThunk<void, ListingId, { state: StateForToggle }>(
  'favorites/toggleRemote',
  async (listingId, { getState, dispatch }) => {
    const { auth, favorites } = getState()
    const uid = auth.user?.uid
    if (!uid) return
    const add = !favorites.ids.includes(listingId)

    dispatch(favoriteWriteStarted({ uid, listingId, add }))
    try {
      await (add ? addFavorite(uid, listingId) : removeFavorite(uid, listingId))
      dispatch(favoriteWriteSucceeded({ uid, listingId, add }))
    } catch {
      // The button shows its own Polish message, never the raw error.
      dispatch(favoriteWriteFailed({ uid, listingId }))
    }
  },
  {
    condition: (listingId, { getState }) => {
      const { auth, favorites } = getState()
      const uid = auth.user?.uid
      // Only once the saved favorites are known (a cache snapshot counts): while loading
      // or after a failed listener, "add" or "remove" could be the wrong action.
      return (
        Boolean(uid) &&
        favorites.uid === uid &&
        favorites.status === 'ready' &&
        !(listingId in favorites.pending)
      )
    },
  },
)

export const selectFavoriteIds = (state: StateWithFavorites) => state.favorites.ids

export const selectIsFavorite = (state: StateWithFavorites, id: ListingId) =>
  state.favorites.ids.includes(id)

export const selectIsFavoritePending = (state: StateWithFavorites, id: ListingId) =>
  id in state.favorites.pending

export const selectFavoriteFailedId = (state: StateWithFavorites) => state.favorites.failedId

export const selectFavoritesStatus = (state: StateWithFavorites) => state.favorites.status

export const selectFavoritesRetryCount = (state: StateWithFavorites) => state.favorites.retryCount
