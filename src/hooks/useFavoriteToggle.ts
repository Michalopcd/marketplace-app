import { useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router'
import { PRODUCT_DETAILS } from '../components/product-details/productDetailsContent'
import { useAppDispatch, useAppSelector } from '../redux/hooks'
import { selectAuthStatus } from '../redux/slices/authSlice'
import {
  favoriteCheckWanted,
  favoritesSyncRetried,
  selectFavoriteFailedId,
  selectFavoritesStatus,
  selectIsFavorite,
  selectIsFavoritePending,
  selectNeedsFavoriteCheck,
  toggleFavoriteRemote,
} from '../redux/slices/favoritesSlice'
import { reloadAfterFailedDownload } from '../services/firestoreLoader'
import type { ListingId } from '../types/listing'
import { PATHS } from '../utils/paths'
import { returnState } from '../utils/returnLocation'

/**
 * The favorite heart of one listing (Issue #58). A signed-in user saves it in
 * Firestore (`toggleFavoriteRemote`); a guest goes to LOGIN with this page in
 * `state.from` (validated by LOGIN, so never an outside address); while the
 * session is being checked a click does nothing. Errors are Polish texts only.
 */
export function useFavoriteToggle(listingId: ListingId) {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const location = useLocation()
  const authStatus = useAppSelector(selectAuthStatus)
  const isFavorite = useAppSelector((state) => selectIsFavorite(state, listingId))
  const isPending = useAppSelector((state) => selectIsFavoritePending(state, listingId))
  const saveFailed = useAppSelector(selectFavoriteFailedId) === listingId
  const loadFailed = useAppSelector(selectFavoritesStatus) === 'error'

  // Maybe an older favorite than the store holds (Issue #84).
  const isUnknown = useAppSelector((state) => selectNeedsFavoriteCheck(state, listingId))
  useEffect(() => {
    if (isUnknown) dispatch(favoriteCheckWanted(listingId))
  }, [dispatch, isUnknown, listingId])

  const toggle = () => {
    if (authStatus === 'unauthenticated') {
      navigate(PATHS.login, { state: returnState(location) })
      return
    }
    if (authStatus === 'authenticated') void dispatch(toggleFavoriteRemote(listingId))
  }

  const retry = () => {
    if (!reloadAfterFailedDownload()) dispatch(favoritesSyncRetried())
  }

  return {
    isFavorite,
    isPending,
    toggle,
    /** This listing's last save failed (rolled back); a card shows only this, not a load error. */
    saveFailed,
    error: saveFailed
      ? PRODUCT_DETAILS.favoriteFailed
      : loadFailed
        ? PRODUCT_DETAILS.favoritesUnavailable
        : null,
    onRetry: loadFailed && !saveFailed ? retry : undefined,
  }
}
