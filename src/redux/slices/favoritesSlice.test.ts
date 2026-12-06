import { describe, expect, it } from 'vitest'
import { setupStore } from '../store'
import {
  favoritesReducer,
  initialFavoritesState,
  selectFavoriteIds,
  selectIsFavorite,
  toggleFavorite,
} from './favoritesSlice'

describe('favoritesReducer', () => {
  it('starts empty', () => {
    expect(favoritesReducer(undefined, { type: 'unknown' })).toEqual(initialFavoritesState)
    expect(initialFavoritesState.ids).toEqual([])
  })

  it('adds a listing that is not a favorite yet', () => {
    const next = favoritesReducer(initialFavoritesState, toggleFavorite('listing-1'))

    expect(next.ids).toEqual(['listing-1'])
  })

  it('removes a listing that already is a favorite', () => {
    const state = { ids: ['listing-1', 'listing-2'] }

    expect(favoritesReducer(state, toggleFavorite('listing-1')).ids).toEqual(['listing-2'])
  })

  it('does not mutate the previous state', () => {
    const state = Object.freeze({ ids: Object.freeze(['listing-1']) as string[] })

    expect(() => favoritesReducer(state, toggleFavorite('listing-2'))).not.toThrow()
    expect(state.ids).toEqual(['listing-1'])
  })
})

describe('favorites selectors (wired into the store)', () => {
  it('reports whether a listing is a favorite', () => {
    const store = setupStore()

    expect(selectIsFavorite(store.getState(), 'listing-1')).toBe(false)

    store.dispatch(toggleFavorite('listing-1'))

    expect(selectIsFavorite(store.getState(), 'listing-1')).toBe(true)
    expect(selectFavoriteIds(store.getState())).toEqual(['listing-1'])
  })
})
