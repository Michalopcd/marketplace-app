
import { useCallback } from 'react'
import { useAppDispatch, useAppSelector } from '../redux/hooks'
import {
  retryProfileCreation,
  selectCurrentUser,
  selectProfileStatus,
  type ProfileStatus,
} from '../redux/slices/authSlice'
import { reloadAfterFailedDownload } from '../services/firestoreLoader'
import { NAME_MAX_LENGTH, NAME_MIN_LENGTH } from '../utils/profileLimits'

export interface UserProfileState {
  profileStatus: ProfileStatus
  retryProfile: (formName?: string) => Promise<void>
  needsName: boolean
}

export function useUserProfile(): UserProfileState {
  const dispatch = useAppDispatch()
  const profileStatus = useAppSelector(selectProfileStatus)
  const user = useAppSelector(selectCurrentUser)

  const displayName = user?.displayName?.trim() ?? ''

  const hasInvalidName =
    displayName.length < NAME_MIN_LENGTH ||
    displayName.length > NAME_MAX_LENGTH

  const retryProfile = useCallback(
    async (formName?: string) => {
      // A name just typed in is not lost: then the download is tried again without a reload.
      if (formName === undefined && reloadAfterFailedDownload()) return
      const name = formName ?? displayName
      await dispatch(retryProfileCreation(name)).unwrap()
    },
    [dispatch, displayName],
  )

  const needsName =
    profileStatus !== 'ready' &&
    profileStatus !== 'checking' &&
    profileStatus !== 'repairing' &&
    profileStatus !== 'unknown' &&
    hasInvalidName

  return {
    profileStatus,
    retryProfile,
    needsName,
  }
}
