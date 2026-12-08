import { useId, useState } from 'react'
import type { UseFormRegisterReturn } from 'react-hook-form'
import { cn } from '../../utils/cn'
import { AlertIcon, EyeIcon, EyeOffIcon } from '../icons/icons'
import { AUTH_CONTENT } from './authContent'

interface FormFieldProps {
  label: string
  type: 'text' | 'email' | 'password'
  autoComplete: string
  /** `register(name)` from React Hook Form (name, ref and handlers). */
  registration: UseFormRegisterReturn
  error?: string
  hint?: string
}

/**
 * A labelled input with an optional hint and inline error (Issue #24). The hint and
 * error are linked with `aria-describedby`; password fields get a show/hide toggle.
 */
export function FormField({ label, type, autoComplete, registration, error, hint }: FormFieldProps) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const [isRevealed, setIsRevealed] = useState(false)

  const isPassword = type === 'password'
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ')

  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-[13px] font-bold">
        {label}
      </label>
      {/*
        One focus frame for the field: while the input has focus (mouse or keyboard)
        the border turns forest and a 1px outline right outside it makes it a solid
        2px frame (an outline, unlike a shadow, also shows in forced-colors mode).
        A field with an error keeps the frame in danger red. The password toggle
        shows its own focus ring instead, so the two never stack.
      */}
      <div
        className={cn(
          'flex min-h-12 items-center rounded-lg border bg-white transition-colors has-disabled:bg-surface has-[input:focus]:outline-1 has-[input:focus]:outline-offset-0',
          error
            ? 'border-danger has-[input:focus]:outline-danger'
            : 'border-field has-[input:focus]:border-forest has-[input:focus]:outline-forest',
        )}
      >
        <input
          {...registration}
          id={id}
          type={isPassword && isRevealed ? 'text' : type}
          autoComplete={autoComplete}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className="min-h-[46px] min-w-0 flex-1 bg-transparent px-3.5 text-[15px] text-ink outline-none focus-visible:outline-none disabled:text-muted"
        />
        {isPassword && (
          <button
            type="button"
            aria-pressed={isRevealed}
            aria-controls={id}
            onClick={() => setIsRevealed((revealed) => !revealed)}
            // Focus ring drawn inside the field, not over its border.
            className="mr-0.5 grid size-11 shrink-0 place-items-center rounded-md text-muted transition-colors hover:text-forest focus-visible:-outline-offset-2"
          >
            {isRevealed ? <EyeOffIcon /> : <EyeIcon />}
            {/* Named after its field: REGISTER has two password toggles. */}
            <span className="sr-only">{`${AUTH_CONTENT.showPassword}: ${label}`}</span>
          </button>
        )}
      </div>
      {hint && (
        <p id={hintId} className="mt-1.5 text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1.5 flex items-start gap-1.5 text-[13px] font-semibold text-danger">
          <AlertIcon className="mt-px shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  )
}
