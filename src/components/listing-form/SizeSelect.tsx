import { useId } from 'react'
import type { UseFormRegisterReturn } from 'react-hook-form'
import { FASHION_SIZES, type FASHION_SUBCATEGORIES } from '../../utils/constants'
import { LISTING_FORM_CONTENT } from './listingFormContent'

type FashionSubcategory = (typeof FASHION_SUBCATEGORIES)[number]

interface SizeSelectProps {
  subcategory: FashionSubcategory
  registration: UseFormRegisterReturn
  error?: string
}

interface SizeGroup {
  label: string
  sizes: readonly string[]
}

function getSizeGroups(subcategory: FashionSubcategory): SizeGroup[] {
  const all = FASHION_SIZES[subcategory]
  const C = LISTING_FORM_CONTENT.sizeSelect

  if (subcategory === 'kids') {
    const heightSizes = all.filter((s) => Number(s) >= 56 && Number(s) <= 164)
    const shoeSizes = all.filter((s) => Number(s) >= 19 && Number(s) <= 38)
    return [
      { label: C.kidsHeight, sizes: heightSizes },
      { label: C.kidsShoes, sizes: shoeSizes },
    ]
  }

  const textSizes = all.filter((s) => /[A-Z]/.test(s))
  const numericSizes = all.filter((s) => /^\d+$/.test(s))
  return [
    { label: C.clothing, sizes: textSizes },
    { label: C.shoes, sizes: numericSizes },
  ]
}

export function SizeSelect({ subcategory, registration, error }: SizeSelectProps) {
  const id = useId()
  const errorId = `${id}-error`
  const groups = getSizeGroups(subcategory)
  const C = LISTING_FORM_CONTENT

  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-[13px] font-bold">
        {C.labels.size}
      </label>
      <select
        {...registration}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="min-h-12 w-full rounded-lg border border-field bg-white px-3.5 text-[15px] text-ink transition-colors focus:border-forest focus:outline-1 focus:outline-offset-0 focus:outline-forest disabled:bg-surface disabled:text-muted"
      >
        <option value="">{C.placeholders.size}</option>
        {groups.map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.sizes.map((size) => (
              <option key={size} value={size}>
                {subcategory === 'kids' && Number(size) >= 56 && Number(size) <= 164
                  ? `${size} cm`
                  : size}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {error && (
        <p id={errorId} className="mt-1.5 flex items-start gap-1.5 text-[13px] font-semibold text-danger">
          <span>{error}</span>
        </p>
      )}
    </div>
  )
}
