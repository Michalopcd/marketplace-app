import { z } from 'zod'
import {
  CATEGORIES,
  CONDITIONS,
  FASHION_SIZES,
  FASHION_SUBCATEGORIES,
  LISTING_LIMITS,
} from './constants'
import { LISTING_FORM_CONTENT } from '../components/listing-form/listingFormContent'

const M = LISTING_FORM_CONTENT.errors

const NUMBER_RE = /^\d+([.,]\d+)?$/
const MAX_DECIMAL_RE = /^\d+([.,]\d{1,2})?$/

const priceSchema = z
  .string()
  .min(1, M.priceRequired)
  .superRefine((v, ctx) => {
    const trimmed = v.trim()
    if (!NUMBER_RE.test(trimmed)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: M.priceInvalid })
      return
    }
    if (!MAX_DECIMAL_RE.test(trimmed)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: M.priceDecimal })
    }
  })
  .transform((v) => {
    const normalized = v.trim().replace(',', '.')
    return Number(normalized)
  })
  .pipe(
    z
      .number({ message: M.priceInvalid })
      .min(LISTING_LIMITS.PRICE_MIN, M.priceMin)
      .max(LISTING_LIMITS.PRICE_MAX, M.priceMax),
  )

function normalizeOptionalString(val: string | undefined): string | undefined {
  if (!val || val.trim() === '') return undefined
  return val.trim()
}

export const listingFormSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, M.titleRequired)
      .min(LISTING_LIMITS.TITLE_MIN, M.titleMin)
      .max(LISTING_LIMITS.TITLE_MAX, M.titleMax),
    description: z
      .string()
      .trim()
      .min(1, M.descriptionRequired)
      .min(LISTING_LIMITS.DESCRIPTION_MIN, M.descriptionMin)
      .max(LISTING_LIMITS.DESCRIPTION_MAX, M.descriptionMax),
    price: priceSchema,
    category: z.enum(CATEGORIES, { message: M.categoryRequired }),
    condition: z.enum(CONDITIONS, { message: M.conditionRequired }),
    subcategory: z
      .string()
      .optional()
      .transform(normalizeOptionalString),
    size: z
      .string()
      .optional()
      .transform(normalizeOptionalString),
    location: z
      .string()
      .trim()
      .max(LISTING_LIMITS.LOCATION_MAX, M.locationMax)
      .optional()
      .or(z.literal(''))
      .transform(normalizeOptionalString),
  })
  .superRefine((data, ctx) => {
    if (data.category === 'fashion') {
      if (
        !data.subcategory ||
        !(FASHION_SUBCATEGORIES as readonly string[]).includes(data.subcategory)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['subcategory'],
          message: M.subcategoryRequired,
        })
        return
      }

      const sub = data.subcategory as (typeof FASHION_SUBCATEGORIES)[number]
      if (data.size) {
        const allowedSizes = FASHION_SIZES[sub] as readonly string[]
        if (!allowedSizes.includes(data.size)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['size'],
            message: M.sizeInvalid,
          })
        }
      }
    } else {
      if (data.subcategory) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['subcategory'],
          message: 'Podkategoria dotyczy tylko Mody.',
        })
      }
      if (data.size) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['size'],
          message: 'Rozmiar dotyczy tylko Mody.',
        })
      }
    }
  })

export type ListingFormValues = z.output<typeof listingFormSchema>
export type ListingFormInput = z.input<typeof listingFormSchema>
