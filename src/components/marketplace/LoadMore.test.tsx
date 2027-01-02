// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { LoadMore } from './LoadMore'

function renderLoadMore(changes: Partial<Parameters<typeof LoadMore>[0]> = {}) {
  const onLoadMore = vi.fn()
  render(
    <LoadMore shownCount={20} hasMore isLoading={false} isPaused={false} isSearch={false} error={null} onLoadMore={onLoadMore} {...changes} />,
  )
  return onLoadMore
}
const status = () => screen.getByRole('status')

describe('LoadMore', () => {
  it('says how many offers are shown and loads more on click', () => {
    const onLoadMore = renderLoadMore()
    expect(status()).toHaveTextContent('Wyświetlono: 20 ofert')
    fireEvent.click(screen.getByRole('button', { name: 'Załaduj więcej' }))
    expect(onLoadMore).toHaveBeenCalledOnce()
  })

  it('says when everything is shown', () => {
    renderLoadMore({ shownCount: 24, hasMore: false })
    expect(status()).toHaveTextContent('Wyświetlono wszystkie: 24 oferty')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('announces loading and keeps the button focusable', () => {
    renderLoadMore({ isLoading: true })
    expect(status()).toHaveTextContent('Ładowanie kolejnych ofert…')
    const button = screen.getByRole('button', { name: 'Załaduj więcej' })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).not.toBeDisabled()
  })

  it.each([
    [0, 'Sprawdziliśmy część ogłoszeń i na razie nic nie pasuje. Szukaj dalej, aby sprawdzić następne.'],
    [3, 'Wyświetlono: 3 oferty. Nie sprawdziliśmy jeszcze wszystkich ogłoszeń.'],
  ])('offers to go on with a search stopped at the reading limit (%i found)', (shownCount, text) => {
    renderLoadMore({ shownCount, isPaused: true, isSearch: true })
    expect(status()).toHaveTextContent(text)
    expect(screen.getByRole('button', { name: 'Szukaj dalej' })).toBeInTheDocument()
  })

  it('shows an error with a retry', () => {
    const onLoadMore = renderLoadMore({ error: 'Brak sieci.' })
    expect(screen.getByRole('alert')).toHaveTextContent('Brak sieci.')
    fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }))
    expect(onLoadMore).toHaveBeenCalledOnce()
  })
})
