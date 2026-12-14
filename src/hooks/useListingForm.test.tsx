// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useListingForm } from './useListingForm'

describe('useListingForm', () => {
  it('initializes with default empty values', () => {
    const { result } = renderHook(() => useListingForm())
    expect(result.current.form.getValues()).toMatchObject({
      title: '',
      description: '',
      price: '',
      subcategory: '',
      size: '',
    })
    
  })

  it('initializes with provided values', () => {
    const { result } = renderHook(() =>
      useListingForm({
        initialValues: {
          title: 'Kurtka',
          price: '99,99',
          category: 'fashion',
          condition: 'good',
          subcategory: 'women',
          size: 'M',
        },
      }),
    )
    expect(result.current.form.getValues().title).toBe('Kurtka')
    expect(result.current.form.getValues().price).toBe('99,99')
    expect(result.current.form.getValues().category).toBe('fashion')
    expect(result.current.form.getValues().subcategory).toBe('women')
    expect(result.current.form.getValues().size).toBe('M')
  })

  it('clears subcategory and size when switching from fashion to another category', async () => {
    const { result } = renderHook(() =>
      useListingForm({
        initialValues: {
          category: 'fashion',
          subcategory: 'women',
          size: 'M',
        },
      }),
    )

    act(() => {
      result.current.form.setValue('category', 'electronics')
    })

    await waitFor(() => {
      expect(result.current.form.getValues().subcategory).toBe('')
      expect(result.current.form.getValues().size).toBe('')
    })
  })

  it('clears size when subcategory changes', async () => {
    const { result } = renderHook(() =>
      useListingForm({
        initialValues: {
          category: 'fashion',
          subcategory: 'women',
          size: 'M',
        },
      }),
    )

    act(() => {
      result.current.form.setValue('subcategory', 'men')
    })

    await waitFor(() => {
      expect(result.current.form.getValues().size).toBe('')
    })
  })

  it('exposes category and subcategory as watched values', () => {
    const { result } = renderHook(() =>
      useListingForm({
        initialValues: {
          category: 'fashion',
          subcategory: 'women',
        },
      }),
    )
    expect(result.current.category).toBe('fashion')
    expect(result.current.subcategory).toBe('women')
  })

  it('provides handleSubmit function', () => {
    const { result } = renderHook(() => useListingForm())
    expect(typeof result.current.handleSubmit).toBe('function')
  })

  it('provides errors object', () => {
    const { result } = renderHook(() => useListingForm())
    expect(result.current.errors).toBeDefined()
  })

  it('does not clear initial subcategory and size on mount', () => {
    const { result } = renderHook(() =>
      useListingForm({
        initialValues: {
          category: 'fashion',
          subcategory: 'women',
          size: 'M',
        },
      }),
    )
    expect(result.current.form.getValues().subcategory).toBe('women')
    expect(result.current.form.getValues().size).toBe('M')
  })

  it('handles rapid category changes without losing state', async () => {
    const { result } = renderHook(() =>
      useListingForm({
        initialValues: {
          category: 'fashion',
          subcategory: 'women',
          size: 'M',
        },
      }),
    )

    act(() => {
      result.current.form.setValue('category', 'electronics')
    })
    act(() => {
      result.current.form.setValue('category', 'fashion')
    })

    await waitFor(() => {
      expect(result.current.category).toBe('fashion')
    })
  })
})
