// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SizeSelect } from './SizeSelect'

function renderSizeSelect(subcategory: 'women' | 'men' | 'kids', error?: string) {
  const registration = {
    name: 'size',
    onChange: vi.fn(),
    onBlur: vi.fn(),
    ref: vi.fn(),
  }
  return render(
    <SizeSelect subcategory={subcategory} registration={registration} error={error} />,
  )
}

describe('SizeSelect', () => {
  it('renders women sizes with clothing and shoe groups', () => {
    renderSizeSelect('women')
    const select = screen.getByRole('combobox', { name: /rozmiar/i })
    expect(select).toBeInTheDocument()

    const groups = select.querySelectorAll('optgroup')
    expect(groups).toHaveLength(2)
    expect(groups[0]).toHaveAttribute('label', 'Odzież')
    expect(groups[1]).toHaveAttribute('label', 'Obuwie')

    const clothing = within(groups[0] as HTMLElement)
    expect(clothing.getByText('XS')).toBeInTheDocument()
    expect(clothing.getByText('XXL')).toBeInTheDocument()

    const shoes = within(groups[1] as HTMLElement)
    expect(shoes.getByText('35')).toBeInTheDocument()
    expect(shoes.getByText('42')).toBeInTheDocument()
  })

  it('renders men sizes with clothing and shoe groups', () => {
    renderSizeSelect('men')
    const select = screen.getByRole('combobox', { name: /rozmiar/i })
    const groups = select.querySelectorAll('optgroup')
    expect(groups).toHaveLength(2)

    const clothing = within(groups[0] as HTMLElement)
    expect(clothing.getByText('3XL')).toBeInTheDocument()

    const shoes = within(groups[1] as HTMLElement)
    expect(shoes.getByText('47')).toBeInTheDocument()
  })

  it('renders kids sizes with height (cm) and shoe groups', () => {
    renderSizeSelect('kids')
    const select = screen.getByRole('combobox', { name: /rozmiar/i })
    const groups = select.querySelectorAll('optgroup')
    expect(groups).toHaveLength(2)
    expect(groups[0]).toHaveAttribute('label', 'Wzrost (cm)')
    expect(groups[1]).toHaveAttribute('label', 'Obuwie')

    const height = within(groups[0] as HTMLElement)
    expect(height.getByText('98 cm')).toBeInTheDocument()
    expect(height.getByText('164 cm')).toBeInTheDocument()

    const shoes = within(groups[1] as HTMLElement)
    expect(shoes.getByText('19')).toBeInTheDocument()
    expect(shoes.getByText('38')).toBeInTheDocument()
  })

  it('shows placeholder option', () => {
    renderSizeSelect('women')
    expect(screen.getByText('Wybierz rozmiar')).toBeInTheDocument()
  })

  it('displays error with aria-invalid', () => {
    renderSizeSelect('women', 'Wybrany rozmiar nie pasuje do podkategorii.')
    const select = screen.getByRole('combobox', { name: /rozmiar/i })
    expect(select).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Wybrany rozmiar nie pasuje do podkategorii.')).toBeInTheDocument()
  })

  it('links error with aria-describedby', () => {
    renderSizeSelect('women', 'Błąd')
    const select = screen.getByRole('combobox', { name: /rozmiar/i })
    const errorId = select.getAttribute('aria-describedby')
    expect(errorId).toBeTruthy()
    const errorEl = document.getElementById(errorId!)
    expect(errorEl).toHaveTextContent('Błąd')
  })
})
