// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { PublicUser } from '../../types/user'
import { SellerCard } from './SellerCard'

const anna: PublicUser = {
  id: 'user-1',
  name: 'Anna Kowalska',
  avatarUrl: null,
  bio: 'Oddaję drugie życie ubraniom.',
  location: 'Warszawa',
  createdAt: '2025-03-12T09:15:00.000Z',
  updatedAt: '2025-03-12T09:15:00.000Z',
}

const section = () => screen.getByRole('region', { name: 'Sprzedający' })

describe('SellerCard', () => {
  it('shows the public profile of the seller', () => {
    render(<SellerCard seller={anna} isLoading={false} error={null} />)

    expect(section()).toHaveTextContent('Anna Kowalska')
    expect(section()).toHaveTextContent('Warszawa')
    expect(section()).toHaveTextContent('Na NÓW od 12 marca 2025')
    expect(section()).toHaveTextContent('Oddaję drugie życie ubraniom.')
  })

  it('shows initials when there is no avatar', () => {
    render(<SellerCard seller={anna} isLoading={false} error={null} />)

    expect(screen.getByText('AK')).toHaveAttribute('aria-hidden', 'true')
  })

  it('shows the avatar photo when there is one', () => {
    render(
      <SellerCard seller={{ ...anna, avatarUrl: '/avatar.webp' }} isLoading={false} error={null} />,
    )

    expect(section().querySelector('img')).toHaveAttribute('src', '/avatar.webp')
    expect(screen.queryByText('AK')).not.toBeInTheDocument()
  })

  it('shows the initials instead of a photo that cannot be loaded', () => {
    render(<SellerCard seller={{ ...anna, avatarUrl: '/gone.webp' }} isLoading={false} error={null} />)
    fireEvent.error(section().querySelector('img') as HTMLImageElement)
    expect(section().querySelector('img')).toBeNull()
    expect(screen.getByText('AK')).toBeInTheDocument()
  })

  it('keeps its heading while loading', () => {
    render(<SellerCard seller={null} isLoading error={null} />)

    expect(screen.getByRole('heading', { name: 'Sprzedający' })).toBeInTheDocument()
    expect(section()).toHaveAttribute('aria-busy', 'true')
  })

  it('explains a failed request', () => {
    render(<SellerCard seller={null} isLoading={false} error="Nie udało się pobrać danych sprzedającego." />)

    expect(section()).toHaveTextContent('Nie udało się pobrać danych sprzedającego.')
  })

  it('explains a missing seller', () => {
    render(<SellerCard seller={null} isLoading={false} error={null} />)

    expect(section()).toHaveTextContent('Sprzedający niedostępny.')
  })
})

