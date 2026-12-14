import { useId } from 'react'
import type { UseFormRegisterReturn } from 'react-hook-form'
import {
  FASHION_SUBCATEGORIES,
  FASHION_SUBCATEGORY_LABELS,
  type FASHION_SUBCATEGORIES as FashionSubcategoriesType,
} from '../../utils/constants'
import { LISTING_FORM_CONTENT } from './listingFormContent'
import { SizeSelect } from './SizeSelect'

type FashionSubcategory = (typeof FashionSubcategoriesType)[number]

interface CategoryFieldsProps {
  category: string
  subcategory: string
  subcategoryRegistration: UseFormRegisterReturn
  sizeRegistration: UseFormRegisterReturn
  subcategoryError?: string
  sizeError?: string
}

export function CategoryFields({
  category,
  subcategory,
  subcategoryRegistration,
  sizeRegistration,
  subcategoryError,
  sizeError,
}: CategoryFieldsProps) {
  const subcategoryId = useId()
  const subcategoryErrorId = `${subcategoryId}-error`
  const C = LISTING_FORM_CONTENT

  if (category !== 'fashion') return null

  const validSubcategory =
    subcategory && (FASHION_SUBCATEGORIES as readonly string[]).includes(subcategory)
      ? (subcategory as FashionSubcategory)
      : null

  return (
    <div className="grid gap-5">
      <div>
        <label htmlFor={subcategoryId} className="mb-2 block text-[13px] font-bold">
          {C.labels.subcategory}
        </label>
        <select
          {...subcategoryRegistration}
          id={subcategoryId}
          aria-invalid={subcategoryError ? true : undefined}
          aria-describedby={subcategoryError ? subcategoryErrorId : undefined}
          className="min-h-12 w-full rounded-lg border border-field bg-white px-3.5 text-[15px] text-ink transition-colors focus:border-forest focus:outline-1 focus:outline-offset-0 focus:outline-forest disabled:bg-surface disabled:text-muted"
        >
          <option value="">{C.placeholders.subcategory}</option>
          {FASHION_SUBCATEGORIES.map((sub) => (
            <option key={sub} value={sub}>
              {FASHION_SUBCATEGORY_LABELS[sub]}
            </option>
          ))}
        </select>
        {subcategoryError && (
          <p
            id={subcategoryErrorId}
            className="mt-1.5 flex items-start gap-1.5 text-[13px] font-semibold text-danger"
          >
            <span>{subcategoryError}</span>
          </p>
        )}
      </div>

      {validSubcategory && (
        <SizeSelect
          subcategory={validSubcategory}
          registration={sizeRegistration}
          error={sizeError}
        />
      )}
    </div>
  )
}
