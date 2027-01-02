import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppDispatch, useAppSelector } from '../redux/hooks'
import {
  FETCH_LISTINGS_ERROR,
  listingRemoved,
  LISTINGS_OFFLINE_ERROR,
  listingsReceived,
  selectKnownListings,
} from '../redux/slices/listingResultsSlice'
import { reloadAfterFailedDownload } from '../services/firestoreLoader'
import { subscribeToListingsByIds } from '../services/listingsService'
import type { Listing, ListingId } from '../types/listing'
import { MARKETPLACE_PAGE_SIZE } from '../utils/constants'
import type { ListingsRequest } from './useListingResults'

/** One live query for up to a page of ids. */
interface Listener {
  ids: ListingId[]
  failed: boolean
  stop: () => void
}

/**
 * What is known about an id; nothing until its listener answers. `uncached`: the local cache
 * has no copy, which says nothing about the server.
 */
type Answer = { state: 'found'; fromCache: boolean } | { state: 'gone' | 'uncached' } | { state: 'failed'; error: string }

export interface ListingsByIds extends ListingsRequest {
  /** The first `wantedCount` listings that exist, in the order of `ids`. */
  listings: Listing[]
  hasMore: boolean
  isLoadingMore: boolean
  /** The next listings failed to load; `retry` asks for those again. */
  loadMoreError: string | null
}

/**
 * The listings with these ids, live, a page at a time (Issue #84): only the first `wantedCount`
 * are read, and deleted ones are made up for by the next ids. Each id is asked for once, so a
 * change of the list reads only what is new in it. The copies are kept in the store with those
 * of the other views.
 */
export function useListingsByIds(ids: readonly ListingId[], wantedCount: number): ListingsByIds {
  const dispatch = useAppDispatch()
  const known = useAppSelector(selectKnownListings)
  const [answers, setAnswers] = useState<Record<ListingId, Answer>>({})
  const [attempt, setAttempt] = useState(0)
  const listeners = useRef(new Set<Listener>())

  const wanted: ListingId[] = []
  let count = 0
  for (const id of ids) {
    if (count === wantedCount) break
    wanted.push(id)
    if (answers[id]?.state !== 'gone') count += 1
  }
  const wantedKey = wanted.join('/')

  useEffect(() => {
    const wantedIds = wantedKey === '' ? [] : wantedKey.split('/')

    const listen = (group: ListingId[]) => {
      const listener: Listener = { ids: group, failed: false, stop: () => {} }
      const isCurrent = () => listeners.current.has(listener)
      const answer = (of: (id: ListingId) => Answer) =>
        setAnswers((current) => ({ ...current, ...Object.fromEntries(group.map((id) => [id, of(id)])) }))

      listeners.current.add(listener)
      listener.stop = subscribeToListingsByIds(
        group,
        ({ listings, fromCache }) => {
          if (!isCurrent()) return
          const found = new Set(listings.map(({ id }) => id))
          dispatch(listingsReceived(listings))
          if (!fromCache) group.filter((id) => !found.has(id)).forEach((id) => dispatch(listingRemoved(id)))
          answer((id) => (found.has(id) ? { state: 'found', fromCache } : { state: fromCache ? 'uncached' : 'gone' }))
        },
        ({ message }) => {
          if (!isCurrent()) return
          // The listener has ended: its listings would no longer update, so they are not shown as current.
          listener.failed = true
          answer(() => ({ state: 'failed', error: message || FETCH_LISTINGS_ERROR }))
        },
      )
    }

    for (const listener of listeners.current) {
      if (listener.ids.some((id) => wantedIds.includes(id))) continue
      listener.stop()
      listeners.current.delete(listener)
    }
    const listened = new Set([...listeners.current].flatMap((listener) => listener.ids))
    const missing = wantedIds.filter((id) => !listened.has(id))
    for (let i = 0; i < missing.length; i += MARKETPLACE_PAGE_SIZE) {
      listen(missing.slice(i, i + MARKETPLACE_PAGE_SIZE))
    }
  }, [dispatch, wantedKey, attempt])

  useEffect(() => {
    const current = listeners.current
    return () => {
      for (const { stop } of current) stop()
      current.clear()
    }
  }, [])

  const retry = useCallback(() => {
    if (reloadAfterFailedDownload()) return
    // Only what failed; without a connection nothing has failed, but nothing is there either.
    const failed = [...listeners.current].filter((listener) => listener.failed)
    const again = failed.length > 0 ? failed : [...listeners.current]
    for (const listener of again) {
      listener.stop()
      listeners.current.delete(listener)
    }
    const forgotten = new Set(again.flatMap((listener) => listener.ids))
    setAnswers((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !forgotten.has(id))))
    setAttempt((current) => current + 1)
  }, [])

  const listings: Listing[] = []
  let isWaiting = false
  let error: string | null = null
  let isStale = false
  let isUncached = false
  for (const id of wanted) {
    const answer = answers[id]
    if (answer?.state === 'failed') {
      error = answer.error
      break
    }
    // Later listings wait for this one, so cards never move apart to let it in.
    if (answer === undefined && known[id] === undefined) {
      isWaiting = true
      break
    }
    if (answer?.state === 'uncached') isUncached = true
    if (answer?.state === 'found' && answer.fromCache) isStale = true
    if (answer?.state !== 'gone' && known[id] !== undefined) listings.push(known[id])
  }
  const isEmpty = listings.length === 0
  // An empty cache says nothing about the favorites: never shown as "no favorites".
  if (isEmpty && isUncached && !isWaiting) error ??= LISTINGS_OFFLINE_ERROR

  return {
    listings,
    isLoading: isEmpty && isWaiting,
    error: isEmpty ? error : null,
    isStale: isStale && !isEmpty,
    retry,
    hasMore: wanted.length < ids.length,
    isLoadingMore: !isEmpty && isWaiting,
    loadMoreError: isEmpty ? null : error,
  }
}
