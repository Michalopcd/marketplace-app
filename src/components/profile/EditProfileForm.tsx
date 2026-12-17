import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { useEditProfile } from '../../hooks/useEditProfile'
import type { PublicUser } from '../../types/user'
import { cn } from '../../utils/cn'
import { PATHS } from '../../utils/paths'
import { BIO_MAX_LENGTH } from '../../utils/profileSchema'

/** From here on the remaining characters are announced. */
const ANNOUNCE_FROM = BIO_MAX_LENGTH - 50
import { AlertIcon } from '../icons/icons'
import { Button } from '../ui/Button'
import { ButtonLink } from '../ui/ButtonLink'
import { AvatarField } from './AvatarField'
import { PROFILE_CONTENT } from './profileContent'

const C = PROFILE_CONTENT.edit

// Below md the header sticks to the top (61 px): a focused or linked field keeps
// its label (about 30 px above it) in view under it.
const fieldClass = (error?: string) =>
  cn(
    'w-full max-md:scroll-mt-28 rounded-lg border bg-white px-3.5 text-[15px] text-ink outline-none transition-colors focus:outline-1 focus:outline-offset-0 disabled:bg-surface disabled:text-muted',
    error ? 'border-danger focus:outline-danger' : 'border-field focus:border-forest focus:outline-forest',
  )

interface FieldProps {
  id: string
  label: string
  optional?: boolean
  hint?: string
  /** Shown right under the field, e.g. the bio counter (mockup). */
  below?: ReactNode
  error?: string
  children: ReactNode
}

function Field({ id, label, optional, hint, below, error, children }: FieldProps) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-[13px] font-bold">
        {label} {optional && <span className="font-semibold text-muted">{C.optional}</span>}
      </label>
      {children}
      {below}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 flex items-start gap-1.5 text-[13px] font-semibold text-danger">
          <AlertIcon className="mt-px shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  )
}

const describedBy = (id: string, error?: string, hint?: string) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined

/** EDIT PROFILE form (Issue #57): photo, name, location and bio, saved together. */
export function EditProfileForm({ uid, profile }: { uid: string; profile: PublicUser }) {
  const form = useEditProfile(uid, profile)
  const nameId = useId()
  const locationId = useId()
  const bioId = useId()
  const counterId = useId()
  const [showSummary, setShowSummary] = useState(false)

  const { errors } = form
  interface FieldError {
    id: string
    label: string
    message?: string
  }
  const allFields: FieldError[] = [

    { id: nameId, label: C.nameLabel, message: errors.name?.message },
    { id: locationId, label: C.locationLabel, message: errors.location?.message },
    { id: bioId, label: C.bioLabel, message: errors.bio?.message },
  ]
  const fieldErrors = allFields.filter((entry): entry is FieldError & { message: string } => Boolean(entry.message))

  const bioLength = (form.watch('bio') ?? '').length
  const name = form.watch('name') || profile.name

  const submit = (event: FormEvent<HTMLFormElement>) => {
    setShowSummary(true)
    void form.submit(event)
  }

  return (
    <>
      {showSummary && fieldErrors.length > 0 && (
        <div role="alert" className="mt-6 rounded-r-lg border-l-[3px] border-danger bg-danger/8 px-4 py-3.5 text-sm">
          <p className="flex items-start gap-2.5 font-bold">
            <AlertIcon className="mt-0.5 shrink-0 text-danger" />
            {C.errorSummary(fieldErrors.length)}
          </p>
          <ul className="mt-2 ml-8 list-disc">
            {fieldErrors.map((entry) => (
              <li key={entry.id}>
                <a href={`#${entry.id}`} className="font-semibold text-danger underline underline-offset-2">
                  {entry.label}: {entry.message}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(form.status === 'error' || form.status === 'avatarFailed') && (
        <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-r-lg border-l-[3px] border-danger bg-danger/8 px-4 py-3.5">
          <AlertIcon className="mt-0.5 shrink-0 text-danger" />
          <p className="text-sm leading-relaxed">{form.status === 'error' ? C.saveError : C.avatarFailed}</p>
        </div>
      )}

      <form noValidate onSubmit={submit} className="mt-6 md:mt-8">
        <fieldset
          disabled={form.isSaving}
          className="grid min-w-0 gap-6 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start lg:gap-8"
        >
          <AvatarField
            name={name}
            avatar={form.avatar}
            onChoose={form.chooseFile}
            onRemove={form.removePhoto}
            onUndo={form.undoPhoto}
          />

          <div className="grid gap-5 rounded-2xl border border-line bg-white p-5 md:p-7">
            <Field id={nameId} label={C.nameLabel} error={errors.name?.message}>
              <input
                {...form.register('name')}
                id={nameId}
                type="text"
                autoComplete="given-name"
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={describedBy(nameId, errors.name?.message)}
                className={cn(fieldClass(errors.name?.message), 'min-h-12')}
              />
            </Field>

            <Field id={locationId} label={C.locationLabel} optional hint={C.locationHint} error={errors.location?.message}>
              <input
                {...form.register('location')}
                id={locationId}
                type="text"
                autoComplete="address-level2"
                aria-invalid={errors.location ? true : undefined}
                aria-describedby={describedBy(locationId, errors.location?.message, C.locationHint)}
                className={cn(fieldClass(errors.location?.message), 'min-h-12')}
              />
            </Field>

            <Field
              id={bioId}
              label={C.bioLabel}
              optional
              error={errors.bio?.message}
              below={
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-1.5 block text-right text-xs tabular-nums',
                    bioLength > BIO_MAX_LENGTH ? 'font-bold text-danger' : 'text-muted',
                  )}
                >
                  {C.counter(bioLength)}
                </span>
              }
            >
              <textarea
                {...form.register('bio')}
                id={bioId}
                rows={6}
                aria-invalid={errors.bio ? true : undefined}
                aria-describedby={[describedBy(bioId, errors.bio?.message), counterId].filter(Boolean).join(' ')}
                className={cn(fieldClass(errors.bio?.message), 'min-h-36 py-3 leading-relaxed')}
              />
              <span id={counterId} className="sr-only">
                {C.counterHint}
              </span>
              <span data-bio-announcer aria-live="polite" className="sr-only">
                {bioLength >= ANNOUNCE_FROM ? C.remaining(BIO_MAX_LENGTH - bioLength) : ''}
              </span>
            </Field>

            <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 md:flex-row md:justify-end">
              <ButtonLink to={PATHS.profile} variant="secondary" className="max-md:w-full">
                {C.cancel}
              </ButtonLink>
              <Button type="submit" isLoading={form.isSaving} className="max-md:w-full">
                {form.isSaving ? C.saving : C.save}
              </Button>
            </div>
          </div>
        </fieldset>
      </form>
    </>
  )
}
