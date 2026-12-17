import { zodResolver } from '@hookform/resolvers/zod'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { useAppDispatch, useAppSelector } from '../redux/hooks'
import { selectCurrentUser, sessionProfileUpdated } from '../redux/slices/authSlice'
import type { PublicUser } from '../types/user'
import { PATHS } from '../utils/paths'
import { profileSchema, type ProfileFormValues } from '../utils/profileSchema'
import { profileSavedState } from '../utils/accountNotice'
import { saveProfile, type AvatarChange } from './saveProfile'
import { useMountedRef } from './useMountedRef'
import { usePreventUnload } from './usePreventUnload'

export type EditProfileStatus = 'idle' | 'saving' | 'error' | 'avatarFailed'

/** The photo shown in the form: the saved one, a local preview of a new file, or none. */
export interface AvatarPreview {
  url: string | null
  change: AvatarChange['kind']
}

/**
 * EDIT PROFILE form (Issue #57). Validated with `profileSchema` (the same limits
 * as the Firestore rules). A new photo is only previewed locally until "Zapisz"
 * (D4). After a full save the page goes back to PROFILE with a notice; when only
 * the photo failed, the form stays with the text already saved.
 */
export function useEditProfile(uid: string, profile: PublicUser) {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const mountedRef = useMountedRef()
  // The account signed in now; a save of `uid` must not act for anyone else.
  const currentUid = useAppSelector(selectCurrentUser)?.uid
  const currentUidRef = useRef(currentUid)
  useEffect(() => {
    currentUidRef.current = currentUid
  }, [currentUid])
  const [status, setStatus] = useState<EditProfileStatus>('idle')
  const [avatar, setAvatar] = useState<AvatarChange>({ kind: 'keep' })
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  // Set synchronously on submit: two quick clicks come before the next render.
  const isSubmittingRef = useRef(false)

  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: profile.name, bio: profile.bio, location: profile.location ?? '' },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    shouldFocusError: true,
  })

  // A preview URL holds the file in memory: release it when replaced or on leave.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const hasChanges = form.formState.isDirty || avatar.kind !== 'keep'
  usePreventUnload(hasChanges || status === 'saving')

  // A new choice makes the old photo error out of date (the text stays saved).
  const clearAvatarError = useCallback(() => {
    setStatus((current) => (current === 'avatarFailed' ? 'idle' : current))
  }, [])

  const chooseFile = useCallback((file: File) => {
    clearAvatarError()
    setAvatar({ kind: 'new', file })
    setPreviewUrl(URL.createObjectURL(file))
  }, [clearAvatarError])

  const removePhoto = useCallback(() => {
    clearAvatarError()
    setAvatar({ kind: 'remove' })
    setPreviewUrl(null)
  }, [clearAvatarError])

  const undoPhoto = useCallback(() => {
    clearAvatarError()
    setAvatar({ kind: 'keep' })
    setPreviewUrl(null)
  }, [clearAvatarError])

  const shown: AvatarPreview = {
    url: avatar.kind === 'new' ? previewUrl : avatar.kind === 'remove' ? null : profile.avatarUrl,
    change: avatar.kind,
  }

  const save = async (values: ProfileFormValues) => {
    setStatus('saving')

    try {
      const result = await saveProfile(uid, values, avatar)
      dispatch(sessionProfileUpdated({ uid, ...result.session }))
      if (!mountedRef.current || currentUidRef.current !== uid) return

      if (result.avatarFailed) {
        // The text is saved: it becomes the new starting point of the form.
        form.reset(values)
        setStatus('avatarFailed')
        return
      }
      form.reset(values)
      setAvatar({ kind: 'keep' })
      navigate(PATHS.profile, { state: profileSavedState(result.sessionFailed) })
    } catch {
      if (mountedRef.current && currentUidRef.current === uid) setStatus('error')
    }
  }

  // The fields are locked while saving; this also stops a scripted resubmit.
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    if (isSubmittingRef.current) {
      event.preventDefault()
      return
    }
    isSubmittingRef.current = true
    try {
      await form.handleSubmit(save)(event)
    } finally {
      isSubmittingRef.current = false
    }
  }

  return {
    register: form.register,
    errors: form.formState.errors,
    watch: form.watch,
    submit,
    status,
    isSaving: status === 'saving',
    hasChanges,
    avatar: shown,
    chooseFile,
    removePhoto,
    undoPhoto,
  }
}
