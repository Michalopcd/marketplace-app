import { useEffect, type FormEvent } from 'react'
import type { FieldValues, SubmitHandler, UseFormReturn } from 'react-hook-form'
import { preloadFirestore } from '../services/firestoreLoader'
import { AUTH_ERROR_MESSAGES } from '../utils/authErrors'

/** The Polish message a rejected auth action carries (useAuth rejects with a string). */
function toServerMessage(error: unknown): string {
  return typeof error === 'string' ? error : AUTH_ERROR_MESSAGES.unknown
}

/**
 * Submit handler shared by the auth forms (Issue #24): validates with the schema,
 * runs `action` once at a time and shows a failure as the form's `root.server` error.
 * Redirects are not done here: GuestOnly reacts to the new auth status.
 */
export function useAuthFormSubmit<T extends FieldValues>(
  form: UseFormReturn<T>,
  action: (values: T) => Promise<unknown>,
) {
  const { handleSubmit, setError, formState } = form
  const isSubmitting = formState.isSubmitting

  // The profile is checked or created right after signing in: its code is ready by then.
  useEffect(preloadFirestore, [])

  const submit: SubmitHandler<T> = async (values) => {
    try {
      await action(values)
    } catch (error) {
      setError('root.server', { message: toServerMessage(error) })
    }
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    // The button and fields are locked while sending; this also stops a scripted resubmit.
    if (isSubmitting) {
      event.preventDefault()
      return
    }
    return handleSubmit(submit)(event)
  }

  return {
    onSubmit,
    isSubmitting,
    serverError: formState.errors.root?.server?.message ?? null,
  }
}
