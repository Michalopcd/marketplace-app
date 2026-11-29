// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FavoriteButton } from './FavoriteButton'

describe('FavoriteButton', () => {
  it('offers to add a listing that is not a favorite', () => {
    render(<FavoriteButton isFavorite={false} onToggle={() => {}} />)

    const button = screen.getByRole('button', { name: 'Dodaj do ulubionych' })
    expect(button).toHaveAttribute('aria-pressed', 'false')
  })

  it('offers to remove a favorite', () => {
    render(<FavoriteButton isFavorite onToggle={() => {}} />)

    const button = screen.getByRole('button', { name: 'Usuń z ulubionych' })
    expect(button).toHaveAttribute('aria-pressed', 'true')
  })

  it('has a single heart that is filled only for a favorite', () => {
    const { container, rerender } = render(<FavoriteButton isFavorite={false} onToggle={() => {}} />)
    expect(container.querySelectorAll('svg')).toHaveLength(1)
    expect(container.querySelector('svg')).toHaveAttribute('fill', 'none')

    rerender(<FavoriteButton isFavorite onToggle={() => {}} />)
    expect(container.querySelectorAll('svg')).toHaveLength(1)
    expect(container.querySelector('svg')).toHaveAttribute('fill', 'currentColor')
  })

  it('turns favorite-coloured when pressed via aria-pressed variants (they win over the variant colours)', () => {
    render(<FavoriteButton isFavorite onToggle={() => {}} />)

    // jsdom has no CSS: the contract is checked on the utilities. A plain `text-favorite`
    // would lose to the secondary variant's `text-forest` (cn() does not resolve conflicts).
    expect(screen.getByRole('button')).toHaveClass(
      'aria-pressed:border-favorite',
      'aria-pressed:text-favorite',
    )
  })

  it('toggles on click', () => {
    const onToggle = vi.fn()
    render(<FavoriteButton isFavorite={false} onToggle={onToggle} />)

    fireEvent.click(screen.getByRole('button'))

    expect(onToggle).toHaveBeenCalledOnce()
  })

  it('keeps its live region in the accessibility tree before the first toggle', () => {
    render(<FavoriteButton isFavorite={false} onToggle={() => {}} />)

    // A region that appears together with its first message is often not announced,
    // so the status itself must never be display:none (no `empty:hidden`).
    expect(screen.getByRole('status')).not.toHaveClass('empty:hidden')
  })

  it('announces the change only after the user toggles', () => {
    const { rerender } = render(<FavoriteButton isFavorite={false} onToggle={() => {}} />)
    const status = screen.getByRole('status')
    expect(status).toBeEmptyDOMElement()

    fireEvent.click(screen.getByRole('button'))
    rerender(<FavoriteButton isFavorite onToggle={() => {}} />)
    expect(status).toHaveTextContent('Dodano do ulubionych.')

    fireEvent.click(screen.getByRole('button'))
    rerender(<FavoriteButton isFavorite={false} onToggle={() => {}} />)
    expect(status).toHaveTextContent('Usunięto z ulubionych.')
  })
})
