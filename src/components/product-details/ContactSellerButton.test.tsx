// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ContactSellerButton } from './ContactSellerButton'

describe('ContactSellerButton', () => {
  it('is an enabled, outlined button ("Kup teraz" is the only filled one)', () => {
    render(<ContactSellerButton />)

    const button = screen.getByRole('button', { name: 'Napisz do sprzedającego' })
    expect(button).toBeEnabled()
    expect(button).not.toHaveClass('bg-forest')
    expect(button).toHaveClass('bg-transparent')
  })

  it('keeps its live region in the accessibility tree before the click', () => {
    render(<ContactSellerButton />)

    expect(screen.getByRole('status')).not.toHaveClass('empty:hidden')
  })

  it('explains that messages are coming later, without leaving the page', () => {
    render(<ContactSellerButton />)
    const status = screen.getByRole('status')
    expect(status).toBeEmptyDOMElement()

    fireEvent.click(screen.getByRole('button', { name: 'Napisz do sprzedającego' }))

    expect(status).toHaveTextContent('Wiadomości będą dostępne w kolejnej wersji NÓW.')
  })
})
