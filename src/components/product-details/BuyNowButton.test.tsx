// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BuyNowButton } from './BuyNowButton'

const buyButton = () => screen.getByRole('button', { name: 'Kup teraz' })

describe('BuyNowButton', () => {
  it('is the large filled main action', () => {
    render(<BuyNowButton />)

    expect(buyButton()).toBeEnabled()
    expect(buyButton()).toHaveClass('bg-forest', 'min-h-14')
  })

  it('explains that purchases are coming soon, in a region present from the start', () => {
    render(<BuyNowButton />)
    const status = screen.getByRole('status')
    expect(status).toBeEmptyDOMElement()
    expect(status).not.toHaveClass('empty:hidden')

    fireEvent.click(buyButton())

    expect(status).toHaveTextContent('Zakupy będą dostępne wkrótce.')
  })

  it('is disabled for a sold listing and points to the explanation', () => {
    render(
      <>
        <BuyNowButton disabledReasonId="sold-note" />
        <p id="sold-note">Ta oferta została już sprzedana.</p>
      </>,
    )

    expect(buyButton()).toBeDisabled()
    expect(buyButton()).toHaveAccessibleDescription('Ta oferta została już sprzedana.')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
