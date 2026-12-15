import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useRef } from 'react'
import { useForm, useFormState, useWatch } from 'react-hook-form'
import { listingFormSchema, type ListingFormInput, type ListingFormValues } from '../utils/listingSchemas'

const DEFAULT_VALUES: ListingFormInput = {
  title: '',
  description: '',
  price: '',
  category: '' as ListingFormInput['category'],
  condition: '' as ListingFormInput['condition'],
  subcategory: '',
  size: '',
}

export interface UseListingFormOptions {
  initialValues?: Partial<ListingFormInput>
}

export function useListingForm(options?: UseListingFormOptions) {
  const form = useForm<ListingFormInput, unknown, ListingFormValues>({
    resolver: zodResolver(listingFormSchema),
    defaultValues: { ...DEFAULT_VALUES, ...options?.initialValues },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    shouldFocusError: true,
  })

  // Errors and submit state through their own subscription: with the React
  // Compiler, reading `form.formState` here was memoised on the stable `form`
  // object, so field messages never appeared after a failed submit (Issue #41).
  const { errors, isSubmitting } = useFormState({ control: form.control })

  const category = useWatch({ control: form.control, name: 'category' })
  const subcategory = useWatch({ control: form.control, name: 'subcategory' })

  const prevCategoryRef = useRef(category)
  const prevSubcategoryRef = useRef(subcategory)
  const isResettingRef = useRef(false)

  useEffect(() => {
    if (prevCategoryRef.current === category) return
    prevCategoryRef.current = category

    if (category !== 'fashion') {
      isResettingRef.current = true
      form.setValue('subcategory', '', { shouldValidate: false })
      form.setValue('size', '', { shouldValidate: false })
      isResettingRef.current = false
    }
  }, [category, form])

  useEffect(() => {
    if (isResettingRef.current) return
    if (prevSubcategoryRef.current === subcategory) return
    prevSubcategoryRef.current = subcategory
    form.setValue('size', '', { shouldValidate: false })
  }, [subcategory, form])

  return {
    form,
    register: form.register,
    errors,
    handleSubmit: form.handleSubmit,
    isSubmitting,
    category,
    subcategory: subcategory ?? '',
  }
}
