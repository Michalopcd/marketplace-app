// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CategoryFields } from './CategoryFields'

function mockRegistration(name: string) {
  return {
    name,
    onChange: vi.fn(),
    onBlur: vi.fn(),
    ref: vi.fn(),
  }
}

function renderCategoryFields(overrides: Partial<Parameters<typeof CategoryFields>[0]> = {}) {
  const defaults = {
    category: 'fashion',
    subcategory: '',
    subcategoryRegistration: mockRegistration('subcategory'),
    sizeRegistration: mockRegistration('size'),
    subcategoryError: undefined,
    sizeError: undefined,
    ...overrides,
  }
  return render(<CategoryFields {...defaults} />)
}

describe('CategoryFields', () => {
  it('renders nothing for non-fashion category', () => {
    const { container } = renderCategoryFields({ category: 'electronics' })
    expect(container.firstChild).toBeNull()
  })

  it('renders subcategory select for fashion', () => {
    renderCategoryFields({ category: 'fashion' })
    expect(screen.getByRole('combobox', { name: /podkategoria/i })).toBeInTheDocument()
  })

  it('renders all subcategory options', () => {
    renderCategoryFields({ category: 'fashion' })
    expect(screen.getByText('Kobiety')).toBeInTheDocument()
    expect(screen.getByText('Mężczyźni')).toBeInTheDocument()
    expect(screen.getByText('Dzieci')).toBeInTheDocument()
  })

  it('does not render SizeSelect without valid subcategory', () => {
    renderCategoryFields({ category: 'fashion', subcategory: '' })
    expect(screen.queryByRole('combobox', { name: /rozmiar/i })).not.toBeInTheDocument()
  })

  it('renders SizeSelect when subcategory is selected', () => {
    renderCategoryFields({ category: 'fashion', subcategory: 'women' })
    expect(screen.getByRole('combobox', { name: /rozmiar/i })).toBeInTheDocument()
  })

  it('displays subcategory error', () => {
    renderCategoryFields({
      category: 'fashion',
      subcategoryError: 'Wybierz podkategorię dla Mody.',
    })
    expect(screen.getByText('Wybierz podkategorię dla Mody.')).toBeInTheDocument()
    const select = screen.getByRole('combobox', { name: /podkategoria/i })
    expect(select).toHaveAttribute('aria-invalid', 'true')
  })

  it('displays size error', () => {
    renderCategoryFields({
      category: 'fashion',
      subcategory: 'women',
      sizeError: 'Wybrany rozmiar nie pasuje do podkategorii.',
    })
    expect(screen.getByText('Wybrany rozmiar nie pasuje do podkategorii.')).toBeInTheDocument()
  })

  it('renders nothing for home category', () => {
    const { container } = renderCategoryFields({ category: 'home' })
    expect(container.firstChild).toBeNull()
  })

  it('renders nothing for sports category', () => {
    const { container } = renderCategoryFields({ category: 'sports' })
    expect(container.firstChild).toBeNull()
  })
})
