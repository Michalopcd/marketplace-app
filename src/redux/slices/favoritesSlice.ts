import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { ListingId } from '../../types/listing'

/**
 * Favorite listings (Issue #14). Session-only for now: Sprint 5 adds the
 * Firestore sync for signed-in users without changing this slice's API.
 */
export interface FavoritesState {
  ids: ListingId[]
}

export const initialFavoritesState: FavoritesState = { ids: [] }

const favoritesSlice = createSlice({
  name: 'favorites',
  initialState: initialFavoritesState,
  reducers: {
    toggleFavorite(state, action: PayloadAction<ListingId>) {
      const id = action.payload
      state.ids = state.ids.includes(id)
        ? state.ids.filter((favoriteId) => favoriteId !== id)
        : [...state.ids, id]
    },
  },
})

export const { toggleFavorite } = favoritesSlice.actions
export const favoritesReducer = favoritesSlice.reducer

/* Typed against the slice so it doesn't import the store (no cycles), as in listingsSlice. */
interface StateWithFavorites {
  favorites: FavoritesState
}

export const selectFavoriteIds = (state: StateWithFavorites) => state.favorites.ids

export const selectIsFavorite = (state: StateWithFavorites, id: ListingId) =>
  state.favorites.ids.includes(id)
