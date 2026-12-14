import { useCallback, useId, useState, type ReactNode } from 'react'
import type { FieldErrors } from 'react-hook-form'
import { useListingForm, type UseListingFormOptions } from '../../hooks/useListingForm'
import {
  CATEGORIES,
  CATEGORY_LABELS,
  CONDITIONS,
  CONDITION_LABELS,
  LISTING_LIMITS,
} from '../../utils/constants'
import type { ListingFormValues } from '../../utils/listingSchemas'
import { AlertIcon } from '../icons/icons'
import { Button } from '../ui/Button'
import { CategoryFields } from './CategoryFields'
import { ImageUpload } from './ImageUpload'
import { isNewImage, type ImageFile } from './imageTypes'
import { LISTING_FORM_CONTENT } from './listingFormContent'

const C = LISTING_FORM_CONTENT

export interface ListingFormData {
  values: ListingFormValues
  images: ImageFile[]
}

export interface ListingFormProps {
  onSubmit: (data: ListingFormData) => void | Promise<void>
  isSubmitting?: boolean
  serverError?: string | null
  initialValues?: UseListingFormOptions['initialValues']
  initialImages?: ImageFile[]
  isEdit?: boolean
  footer?: ReactNode
}

interface FormFieldWrapperProps {
  label: string
  htmlFor: string
  error?: string
  hint?: string
  children: ReactNode
}

function FormFieldWrapper({ label, htmlFor, error, hint, children }: FormFieldWrapperProps) {
  const hintId = `${htmlFor}-hint`
  const errorId = `${htmlFor}-error`

  return (
    <div>
      <label htmlFor={htmlFor} className="mb-2 block text-[13px] font-bold">
        {label}
      </label>
      {children}
      {hint && !error && (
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

function getDescribedBy(id: string, error?: string, hint?: string): string | undefined {
  const parts = [error && `${id}-error`, hint && !error && `${id}-hint`].filter(Boolean)
  return parts.length > 0 ? parts.join(' ') : undefined
}

function hasErrors(errors: FieldErrors): boolean {
  return Object.keys(errors).length > 0
}

function isImageReady(img: ImageFile): boolean {
  if (isNewImage(img)) {
    return img.processed !== null && !img.processing && img.error === null
  }
  return true
}

export function ListingForm({
  onSubmit,
  isSubmitting = false,
  serverError = null,
  initialValues,
  initialImages = [],
  isEdit = false,
  footer,
}: ListingFormProps) {
  const headingId = useId()

  const titleId = useId()
  const descriptionId = useId()
  const priceId = useId()
  const categoryId = useId()
  const conditionId = useId()
  const locationId = useId()

  const {
    register,
    errors,
    handleSubmit,
    isSubmitting: formIsSubmitting,
    category,
    subcategory,
  } = useListingForm({ initialValues })

  const busy = isSubmitting || formIsSubmitting

  const [images, setImages] = useState<ImageFile[]>(initialImages)
  const [imageError, setImageError] = useState<string | null>(null)
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const hasProcessingImages = images.some((img) => isNewImage(img) && img.processing)
  const hasErrorImages = images.some((img) => isNewImage(img) && img.error !== null)
  const isBlocked = hasProcessingImages || hasErrorImages

  const validateImages = useCallback((): ImageFile[] | null => {
    if (hasProcessingImages) {
      setImageError('Poczekaj na zakończenie przetwarzania zdjęć.')
      setShowErrorSummary(true)
      return null
    }

    if (hasErrorImages) {
      setImageError('Usuń zdjęcia z błędami przed publikacją.')
      setShowErrorSummary(true)
      return null
    }

    const readyImages = images.filter(isImageReady)

    if (readyImages.length < LISTING_LIMITS.IMAGES_MIN) {
      setImageError(C.errors.imagesRequired)
      setShowErrorSummary(true)
      return null
    }

    if (readyImages.length > LISTING_LIMITS.IMAGES_MAX) {
      setImageError(C.errors.imagesMax)
      setShowErrorSummary(true)
      return null
    }

    return readyImages
  }, [images, hasProcessingImages, hasErrorImages])

  const handleFormSubmit = useCallback(
    async (values: ListingFormValues) => {
      const readyImages = validateImages()
      if (!readyImages) return

      setImageError(null)
      setShowErrorSummary(false)
      setSubmitError(null)

      try {
        await onSubmit({ values, images: readyImages })
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Wystąpił nieoczekiwany błąd.'
        setSubmitError(message)
      }
    },
    [validateImages, onSubmit],
  )

  const handleInvalid = useCallback(() => {
    setShowErrorSummary(true)
    validateImages()
  }, [validateImages])

  const inputClasses =
    'min-h-12 w-full rounded-lg border bg-white px-3.5 text-[15px] text-ink transition-colors focus:outline-1 focus:outline-offset-0 disabled:bg-surface disabled:text-muted'

  const fieldBorder = (error?: string) =>
    error
      ? 'border-danger focus:outline-danger'
      : 'border-field focus:border-forest focus:outline-forest'

  const effectiveServerError = serverError ?? submitError

  return (
    <section aria-labelledby={headingId}>
      <h1
        id={headingId}
        className="font-display text-[34px] leading-[1.05] tracking-[-0.025em] md:text-[44px]"
      >
        {isEdit ? C.headingEdit : C.heading}
      </h1>
      <p className="mt-2.5 text-sm text-muted md:text-[15px]">
        {isEdit ? C.leadEdit : C.lead}
      </p>

      {/* Error summary */}
      {showErrorSummary && (hasErrors(errors) || imageError) && (
        <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-r-lg border-l-[3px] border-danger bg-danger/8 px-4 py-3.5">
          <AlertIcon className="mt-0.5 shrink-0 text-danger" />
          <p className="text-sm leading-relaxed">{C.errorSummary}</p>
        </div>
      )}

      {/* Server error */}
      {effectiveServerError && (
        <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-r-lg border-l-[3px] border-danger bg-danger/8 px-4 py-3.5">
          <AlertIcon className="mt-0.5 shrink-0 text-danger" />
          <p className="text-sm leading-relaxed">{effectiveServerError}</p>
        </div>
      )}

      <form
        noValidate
        aria-labelledby={headingId}
        onSubmit={handleSubmit(handleFormSubmit, handleInvalid)}
        className="mt-6 md:mt-7"
      >
        <fieldset disabled={busy} className="grid min-w-0 gap-5">
          {/* Title */}
          <FormFieldWrapper label={C.labels.title} htmlFor={titleId} error={errors.title?.message}>
            <input
              {...register('title')}
              id={titleId}
              type="text"
              autoComplete="off"
              placeholder={C.placeholders.title}
              aria-invalid={errors.title ? true : undefined}
              aria-describedby={getDescribedBy(titleId, errors.title?.message)}
              className={`${inputClasses} ${fieldBorder(errors.title?.message)}`}
            />
          </FormFieldWrapper>

          {/* Description */}
          <FormFieldWrapper
            label={C.labels.description}
            htmlFor={descriptionId}
            error={errors.description?.message}
          >
            <textarea
              {...register('description')}
              id={descriptionId}
              rows={5}
              placeholder={C.placeholders.description}
              aria-invalid={errors.description ? true : undefined}
              aria-describedby={getDescribedBy(descriptionId, errors.description?.message)}
              className={`${inputClasses} resize-y py-3 ${fieldBorder(errors.description?.message)}`}
            />
          </FormFieldWrapper>

          {/* Price */}
          <FormFieldWrapper
            label={C.labels.price}
            htmlFor={priceId}
            error={errors.price?.message}
            hint={C.hints.price}
          >
            <input
              {...register('price')}
              id={priceId}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder={C.placeholders.price}
              aria-invalid={errors.price ? true : undefined}
              aria-describedby={getDescribedBy(priceId, errors.price?.message, C.hints.price)}
              className={`${inputClasses} ${fieldBorder(errors.price?.message)}`}
            />
          </FormFieldWrapper>

          {/* Category + Condition row */}
          <div className="grid gap-5 md:grid-cols-2">
            {/* Category */}
            <FormFieldWrapper
              label={C.labels.category}
              htmlFor={categoryId}
              error={errors.category?.message}
            >
              <select
                {...register('category')}
                id={categoryId}
                aria-invalid={errors.category ? true : undefined}
                aria-describedby={getDescribedBy(categoryId, errors.category?.message)}
                className={`${inputClasses} ${fieldBorder(errors.category?.message)}`}
              >
                <option value="">{C.placeholders.category}</option>
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </FormFieldWrapper>

            {/* Condition */}
            <FormFieldWrapper
              label={C.labels.condition}
              htmlFor={conditionId}
              error={errors.condition?.message}
            >
              <select
                {...register('condition')}
                id={conditionId}
                aria-invalid={errors.condition ? true : undefined}
                aria-describedby={getDescribedBy(conditionId, errors.condition?.message)}
                className={`${inputClasses} ${fieldBorder(errors.condition?.message)}`}
              >
                <option value="">{C.placeholders.condition}</option>
                {CONDITIONS.map((cond) => (
                  <option key={cond} value={cond}>
                    {CONDITION_LABELS[cond]}
                  </option>
                ))}
              </select>
            </FormFieldWrapper>
          </div>

          {/* Fashion: Subcategory + Size */}
          <CategoryFields
            category={category}
            subcategory={subcategory}
            subcategoryRegistration={register('subcategory')}
            sizeRegistration={register('size')}
            subcategoryError={errors.subcategory?.message}
            sizeError={errors.size?.message}
          />

          {/* Location */}
          <FormFieldWrapper
            label={C.labels.location}
            htmlFor={locationId}
            error={errors.location?.message}
          >
            <input
              {...register('location')}
              id={locationId}
              type="text"
              autoComplete="address-level2"
              placeholder={C.placeholders.location}
              aria-invalid={errors.location ? true : undefined}
              aria-describedby={getDescribedBy(locationId, errors.location?.message)}
              className={`${inputClasses} ${fieldBorder(errors.location?.message)}`}
            />
          </FormFieldWrapper>

          {/* Images */}
          <ImageUpload
            images={images}
            onChange={setImages}
            disabled={busy}
            error={imageError ?? undefined}
          />
        </fieldset>

        <Button
          type="submit"
          size="lg"
          fullWidth
          isLoading={busy}
          disabled={isBlocked}
          className="mt-6 md:mt-7"
        >
          {busy
            ? (isEdit ? C.submittingEdit : C.submitting)
            : hasProcessingImages
              ? 'Przetwarzanie zdjęć…'
              : hasErrorImages
                ? 'Usuń zdjęcia z błędami'
                : (isEdit ? C.submitEdit : C.submit)}
        </Button>

        <p role="status" className="sr-only">
          {busy ? (isEdit ? C.submittingEdit : C.submitting) : ''}
        </p>
      </form>

      {footer && (
        <div className="mt-6 border-t border-line pt-5">{footer}</div>
      )}
    </section>
  )
}
