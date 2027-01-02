import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import {
  addFavorite,
  findFavorites,
  getOlderFavorites,
  removeFavorite,
  type FavoritesCursor,
  type FavoritesPage,
} from '../../services/favoritesService'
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
 *
 * The listener holds only the newest favorites (Issue #84). Older ids are read a page at a time
 * for FAVORITES (`olderIds`); for the heart of any other listing `checks` asks the server about
 * that listing alone. Until the answer the heart looks empty, and a click on it can only add,
 * which is a success also when the favorite exists.
 * Everything belongs to `uid`: actions of another account are ignored, and a
 * sign-out or an account change clears it all.
 */
export type FavoritesStatus = 'idle' | 'loading' | 'ready' | 'error'

/** What is known about a listing outside the loaded ids. */
type FavoriteCheck = 'wanted' | 'asked' | 'yes' | 'no' | 'failed'

export interface FavoritesState {
  ids: ListingId[]
  serverIds: ListingId[]
  /** Read once, right after `serverIds` in the order of time. */
  olderIds: ListingId[]
  /** Where the favorites not read yet begin; `null` when all are known. */
  olderCursor: FavoritesCursor | null
  /** The download of older ids in progress; an answer of any other is ignored. */
  olderRequestId: string | null
  olderError: string | null
  checks: Record<ListingId, FavoriteCheck>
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
  olderIds: [],
  olderCursor: null,
  olderRequestId: null,
  olderError: null,
  checks: {},
  pending: {},
  uid: null,
  status: 'idle',
  error: null,
  failedId: null,
  subscriptionId: null,
  retryCount: 0,
}

function shownIds({ serverIds, olderIds, pending }: FavoritesState): ListingId[] {
  const shown = [...serverIds, ...olderIds].filter((id) => pending[id] !== false)
  // A new favorite is the newest one (D5: newest first).
  const added = Object.keys(pending).filter((id) => pending[id] && !shown.includes(id))
  return [...added, ...shown]
}

/** Replaces the live ids, keeping the older ones right after them, without a gap or a repeat. */
function receiveNewest(state: FavoritesState, { ids, cursor }: FavoritesPage): void {
  const previous = state.serverIds
  const live = new Set(ids)
  state.serverIds = ids

  if (!cursor) {
    state.olderIds = []
    state.olderCursor = null
  } else if (!previous.some((id) => live.has(id))) {
    // Nothing in common: there may be favorites between these ids and the older ones.
    state.olderIds = []
    state.olderCursor = cursor
  } else {
    // What followed the last live id was pushed out by newer favorites; anything else missing was removed.
    const last = previous.indexOf(ids[ids.length - 1])
    const pushedOut = last === -1 ? [] : previous.slice(last + 1).filter((id) => !live.has(id))
    state.olderIds = [...new Set([...pushedOut, ...state.olderIds.filter((id) => !live.has(id))])]
    if (state.olderIds.length === 0) state.olderCursor = cursor
  }
}

const isLoaded = ({ serverIds, olderIds }: FavoritesState, id: ListingId) =>
  serverIds.includes(id) || olderIds.includes(id)

/** Only the server can tell, and it has not been asked yet. */
const needsCheck = (state: FavoritesState, id: ListingId) =>
  state.olderCursor !== null && state.checks[id] === undefined && !(id in state.pending) && !isLoaded(state, id)

interface WritePayload {
  uid: UserId
  listingId: ListingId
  add: boolean
}

/** The next page of favorite ids, for FAVORITES (Issue #84). */
export const loadOlderFavorites = createAsyncThunk<
  FavoritesPage & { after: FavoritesCursor },
  void,
  { state: StateWithFavorites }
>(
  'favorites/loadOlder',
  async (_, { getState }) => {
    const { uid, olderCursor } = getState().favorites
    if (!uid || !olderCursor) throw new Error()
    return { ...(await getOlderFavorites(uid, olderCursor)), after: olderCursor }
  },
  {
    condition: (_, { getState }) => {
      const { status, olderCursor, olderRequestId } = getState().favorites
      return status === 'ready' && olderCursor !== null && olderRequestId === null
    },
  },
)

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
      action: PayloadAction<FavoritesPage & { subscriptionId: string; fromCache: boolean }>,
    ) {
      if (action.payload.subscriptionId !== state.subscriptionId) return
      receiveNewest(state, action.payload)
      for (const [id, check] of Object.entries(state.checks)) {
        // The live ids know better; the server answers again, so a failed check can be repeated.
        if (isLoaded(state, id) || (check === 'failed' && !action.payload.fromCache)) delete state.checks[id]
      }
      state.ids = shownIds(state)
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

    /** A heart is shown whose state only the server can tell; `useFavoritesSync` asks for all at once. */
    favoriteCheckWanted(state, { payload: id }: PayloadAction<ListingId>) {
      if (needsCheck(state, id)) state.checks[id] = 'wanted'
    },

    favoriteChecksStarted(state, action: PayloadAction<ListingId[]>) {
      for (const id of action.payload) state.checks[id] = 'asked'
    },

    favoriteChecksEnded(state, action: PayloadAction<{ uid: UserId; asked: ListingId[]; found: ListingId[] | null }>) {
      const { uid, asked, found } = action.payload
      if (state.uid !== uid) return
      for (const id of asked) {
        // Saved or loaded meanwhile: that is newer than this answer.
        if (state.checks[id] !== 'asked') continue
        state.checks[id] = found === null ? 'failed' : found.includes(id) ? 'yes' : 'no'
      }
    },

    favoritesCleared(state) {
      Object.assign(state, initialFavoritesState, { retryCount: state.retryCount })
    },

    favoriteWriteStarted(state, action: PayloadAction<WritePayload>) {
      const { uid, listingId, add } = action.payload
      if (state.uid !== uid) return
      state.pending[listingId] = add
      if (state.failedId === listingId) state.failedId = null
      state.ids = shownIds(state)
    },

    favoriteWriteSucceeded(state, action: PayloadAction<WritePayload>) {
      const { uid, listingId, add } = action.payload
      if (state.uid !== uid) return
      delete state.pending[listingId]
      // The server accepted it; the next snapshot confirms it (or reports a later change).
      const without = state.serverIds.filter((id) => id !== listingId)
      state.serverIds = add ? [listingId, ...without] : without
      state.olderIds = state.olderIds.filter((id) => id !== listingId)
      if (add) delete state.checks[listingId]
      else if (state.olderCursor !== null) state.checks[listingId] = 'no'
      state.ids = shownIds(state)
    },

    favoriteWriteFailed(state, action: PayloadAction<Omit<WritePayload, 'add'>>) {
      const { uid, listingId } = action.payload
      if (state.uid !== uid) return
      delete state.pending[listingId]
      state.failedId = listingId
      state.ids = shownIds(state)
    },
  },
  extraReducers: (builder) => {
    const clear = (state: FavoritesState) => {
      Object.assign(state, initialFavoritesState, { retryCount: state.retryCount })
    }
    builder
      .addCase(loadOlderFavorites.pending, (state, { meta }) => {
        state.olderRequestId = meta.requestId
        state.olderError = null
      })
      .addCase(loadOlderFavorites.fulfilled, (state, { meta, payload }) => {
        if (state.olderRequestId !== meta.requestId) return
        state.olderRequestId = null
        // The live ids moved meanwhile: this page would not follow them. It is asked for again.
        if (state.olderCursor?.id !== payload.after.id) return
        state.olderIds.push(...payload.ids.filter((id) => !isLoaded(state, id)))
        state.olderCursor = payload.cursor ?? null
        state.ids = shownIds(state)
      })
      .addCase(loadOlderFavorites.rejected, (state, { meta, error }) => {
        if (state.olderRequestId !== meta.requestId) return
        state.olderRequestId = null
        state.olderError = error.message ?? ''
      })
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
  favoriteCheckWanted,
  favoritesCleared,
} = favoritesSlice.actions
const { favoriteChecksStarted, favoriteChecksEnded } = favoritesSlice.actions
const { favoriteWriteStarted, favoriteWriteSucceeded, favoriteWriteFailed } = favoritesSlice.actions
export const favoritesReducer = favoritesSlice.reducer

/* Typed against the slices so it doesn't import the store (no cycles), as in listingResultsSlice. */
interface StateWithFavorites {
  favorites: FavoritesState
}

interface StateForToggle extends StateWithFavorites {
  auth: AuthState
}

/** Asks the server about every listing wanted so far, in one go (Issue #84). */
export const checkFavorites = createAsyncThunk<void, void, { state: StateWithFavorites }>(
  'favorites/check',
  async (_, { getState, dispatch }) => {
    const { uid, checks } = getState().favorites
    const asked = Object.keys(checks).filter((id) => checks[id] === 'wanted')
    if (!uid || asked.length === 0) return

    dispatch(favoriteChecksStarted(asked))
    const found = await findFavorites(uid, asked).catch(() => null)
    dispatch(favoriteChecksEnded({ uid, asked, found }))
  },
)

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
    const uid = getState().auth.user?.uid
    if (!uid) return
    const add = !selectIsFavorite(getState(), listingId)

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

export const selectIsFavorite = ({ favorites }: StateWithFavorites, id: ListingId) =>
  favorites.ids.includes(id) || (favorites.checks[id] === 'yes' && favorites.pending[id] !== false)

export const selectNeedsFavoriteCheck = (state: StateWithFavorites, id: ListingId) => needsCheck(state.favorites, id)

export const selectHasWantedChecks = (state: StateWithFavorites) =>
  Object.values(state.favorites.checks).includes('wanted')

export const selectHasOlderFavorites = (state: StateWithFavorites) => state.favorites.olderCursor !== null

export const selectIsLoadingOlderFavorites = (state: StateWithFavorites) => state.favorites.olderRequestId !== null

export const selectOlderFavoritesError = (state: StateWithFavorites) => state.favorites.olderError

export const selectIsFavoritePending = (state: StateWithFavorites, id: ListingId) =>
  id in state.favorites.pending

export const selectFavoriteFailedId = (state: StateWithFavorites) => state.favorites.failedId

export const selectFavoritesStatus = (state: StateWithFavorites) => state.favorites.status

export const selectFavoritesRetryCount = (state: StateWithFavorites) => state.favorites.retryCount
