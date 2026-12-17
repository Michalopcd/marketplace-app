// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { initialOf } from '../../utils/profileDisplay'
import { Avatar } from './Avatar'

describe('Avatar (Issue #57)', () => {
  it('shows the photo with an accessible name', () => {
    const { container } = render(<Avatar name="Anna" url="https://img/a.webp" label="Zdjęcie profilowe: Anna" />)
    expect(screen.getByRole('img', { name: 'Zdjęcie profilowe: Anna' })).toBeInTheDocument()
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://img/a.webp')
  })

  it('shows the initial when there is no photo', () => {
    render(<Avatar name="łucja" url={null} label="Zdjęcie profilowe: Łucja" />)
    expect(screen.getByRole('img', { name: 'Zdjęcie profilowe: Łucja' })).toHaveTextContent('Ł')
  })

  it('is hidden from screen readers without a label (the name is written next to it)', () => {
    const { container } = render(<Avatar name="Anna" url={null} />)
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true')
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('uses a placeholder for an empty name', () => {
    expect(initialOf('  ')).toBe('?')
  })

  it('falls back to the initial when the photo fails to load (e.g. a deleted file)', () => {
    const { container } = render(<Avatar name="Anna" url="https://img/gone.webp" label="Zdjęcie profilowe: Anna" />)
    fireEvent.error(container.querySelector('img') as HTMLImageElement)

    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByRole('img', { name: 'Zdjęcie profilowe: Anna' })).toHaveTextContent('A')
  })

  it('tries again when the photo URL changes', () => {
    const { container, rerender } = render(<Avatar name="Anna" url="https://img/gone.webp" />)
    fireEvent.error(container.querySelector('img') as HTMLImageElement)

    rerender(<Avatar name="Anna" url="https://img/new.webp" />)

    expect(container.querySelector('img')).toHaveAttribute('src', 'https://img/new.webp')
  })
})
