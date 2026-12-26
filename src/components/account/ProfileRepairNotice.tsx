import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useUserProfile } from '../../hooks/useUserProfile'
import { NAME_MAX_LENGTH, NAME_MIN_LENGTH } from '../../utils/profileLimits'
import { AlertIcon } from '../icons/icons'
import { Button } from '../ui/Button'
import { ACCOUNT_CONTENT as C } from './accountContent'

export function ProfileRepairNotice() {
  const { profileStatus, retryProfile, needsName } = useUserProfile()
  const [name, setName] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  const nameInputId = useId()
  const nameErrorId = useId()

  const shouldShow =
    profileStatus === 'error' || profileStatus === 'missing' || profileStatus === 'repairing'
  const isRepairing = profileStatus === 'repairing'

  const [lastReason, setLastReason] = useState<'error' | 'missing'>('error')

  const message =
    isRepairing
      ? (lastReason === 'missing' ? C.repair.missingMessage : C.repair.errorMessage)
      : (profileStatus === 'missing' ? C.repair.missingMessage : C.repair.errorMessage)

  useEffect(() => {
    if (shouldShow && !isRepairing) alertRef.current?.focus()
  }, [shouldShow, isRepairing])

  if (!shouldShow) return null

  function validateName(value: string): string | null {
    const trimmed = value.trim()
    if (trimmed.length === 0) return C.repair.nameRequired
    if (trimmed.length < NAME_MIN_LENGTH) return C.repair.nameTooShort
    if (trimmed.length > NAME_MAX_LENGTH) return C.repair.nameTooLong
    return null
  }

  async function handleRetry(e: FormEvent) {
    e.preventDefault()

    if (needsName) {
      const error = validateName(name)
      if (error) {
        setNameError(error)
        return
      }
    }

    setNameError(null)
    if (profileStatus === 'error' || profileStatus === 'missing') {
      setLastReason(profileStatus)
    }
    try {
      await retryProfile(needsName ? name.trim() : undefined)
    } catch {
      // profileStatus is set to 'error' by the thunk
    }
  }

  return (
    <div
      ref={alertRef}
      role="alert"
      tabIndex={-1}
      className="mt-6 rounded-xl border border-sun bg-sun/20 p-4 md:mt-8 md:px-5 md:py-5"
    >
      <div className="flex items-start gap-2.5 md:gap-3">
        <AlertIcon className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-relaxed">{C.repair.title}</p>
          <p className="mt-1 text-sm leading-relaxed">{message}</p>

          <form onSubmit={handleRetry} className="mt-3">
            {needsName && (
              <div className="mb-3">
                <label htmlFor={nameInputId} className="block text-sm font-medium">
                  {C.repair.nameLabel}
                </label>
                <input
                  id={nameInputId}
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value)
                    if (nameError) setNameError(null)
                  }}
                  placeholder={C.repair.namePlaceholder}
                  minLength={NAME_MIN_LENGTH}
                  maxLength={NAME_MAX_LENGTH}
                  aria-invalid={nameError ? true : undefined}
                  aria-describedby={nameError ? nameErrorId : undefined}
                  disabled={isRepairing}
                  className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm focus:border-forest focus:outline-none focus:ring-1 focus:ring-forest disabled:opacity-50"
                />
                {nameError && (
                  <p id={nameErrorId} className="mt-1 text-xs text-red-600">
                    {nameError}
                  </p>
                )}
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isRepairing}
              disabled={isRepairing}
            >
              {isRepairing ? C.repair.retrying : C.repair.retryButton}
            </Button>
          </form>
        </div>
      </div>
    </div>
  )
}
