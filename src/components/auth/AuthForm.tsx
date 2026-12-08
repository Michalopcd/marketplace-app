import { useEffect, useId, useRef, type FormEventHandler, type ReactNode } from 'react'
import { AlertIcon } from '../icons/icons'
import { Button } from '../ui/Button'

interface AuthFormProps {
  title: string
  lead: string
  /** Firebase error to announce above the form, or `null`. */
  serverError: string | null
  isSubmitting: boolean
  submitLabel: string
  submittingLabel: string
  onSubmit: FormEventHandler<HTMLFormElement>
  /** The form fields. */
  children: ReactNode
  /** Link to the other auth page. */
  footer: ReactNode
}

/**
 * Shared frame of the LOGIN and REGISTER forms (Issue #24): the page heading, the
 * Firebase error banner, the fields (locked while sending) and the submit button.
 */
export function AuthForm({
  title,
  lead,
  serverError,
  isSubmitting,
  submitLabel,
  submittingLabel,
  onSubmit,
  children,
  footer,
}: AuthFormProps) {
  const headingId = useId()
  const formRef = useRef<HTMLFormElement>(null)

  // The fields were locked while sending, so focus fell to the page body. After a
  // Firebase error it goes back to the first field, ready for a correction. The
  // message itself is announced once, by role="alert" (focusing it too would make
  // some screen readers read it twice).
  useEffect(() => {
    if (serverError) formRef.current?.querySelector('input')?.focus()
  }, [serverError])

  return (
    <section aria-labelledby={headingId}>
      <h1
        id={headingId}
        className="font-display text-[34px] leading-[1.05] tracking-[-0.025em] md:text-[44px]"
      >
        {title}
      </h1>
      <p className="mt-2.5 text-sm text-muted md:text-[15px]">{lead}</p>

      {serverError && (
        <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-r-lg border-l-[3px] border-danger bg-danger/8 px-4 py-3.5">
          <AlertIcon className="mt-0.5 shrink-0 text-danger" />
          <p className="text-sm leading-relaxed">{serverError}</p>
        </div>
      )}

      <form ref={formRef} noValidate aria-labelledby={headingId} onSubmit={onSubmit} className="mt-6 md:mt-7">
        <fieldset disabled={isSubmitting} className="grid min-w-0 gap-5">
          {children}
        </fieldset>
        <Button
          type="submit"
          size="lg"
          fullWidth
          isLoading={isSubmitting}
          className="mt-6 md:mt-7"
        >
          {isSubmitting ? submittingLabel : submitLabel}
        </Button>
        {/* Always rendered, so screen readers announce the change. */}
        <p role="status" className="sr-only">
          {isSubmitting ? submittingLabel : ''}
        </p>
      </form>

      <p className="mt-6 border-t border-line pt-5 text-center text-sm text-muted">{footer}</p>
    </section>
  )
}
