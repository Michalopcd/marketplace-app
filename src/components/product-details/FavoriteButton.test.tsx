// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { createRef, useImperativeHandle, useState, type Ref } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { FavoriteButton } from './FavoriteButton'

/** Lets a test end the save started by a click, as the store does. */
interface SaveController {
  finish: (ok: boolean) => void
  /** The listener reports a change made elsewhere (no click, no save). */
  sync: (isFavorite: boolean) => void
}

/** A parent like PRODUCT DETAILS: a click flips the heart and starts saving at once. */
function Saving({ ref, initial = false }: { ref: Ref<SaveController>; initial?: boolean }) {
  const [state, setState] = useState({ isFavorite: initial, isPending: false, failed: false })
  useImperativeHandle(ref, () => ({
    finish: (ok) =>
      setState((current) => ({
        isFavorite: ok ? current.isFavorite : !current.isFavorite,
        isPending: false,
        failed: !ok,
      })),
    sync: (isFavorite) => setState({ isFavorite, isPending: false, failed: false }),
  }))
  return (
    <FavoriteButton
      isFavorite={state.isFavorite}
      isPending={state.isPending}
      error={state.failed ? 'Nie udało się zapisać.' : null}
      onToggle={() => setState((current) => ({ isFavorite: !current.isFavorite, isPending: true, failed: false }))}
    />
  )
}

function renderSaving(initial = false) {
  const controller = createRef<SaveController>()
  const result = render(<Saving ref={controller} initial={initial} />)
  return {
    ...result,
    finish: (ok: boolean) => act(() => controller.current?.finish(ok)),
    sync: (isFavorite: boolean) => act(() => controller.current?.sync(isFavorite)),
  }
}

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


  describe('saving in Firestore (Issue #58)', () => {
    it('announces nothing when a click did not change the state (guest, ignored click)', () => {
      render(<FavoriteButton isFavorite={false} onToggle={() => {}} />)
      fireEvent.click(screen.getByRole('button'))
      expect(screen.getByRole('status')).toBeEmptyDOMElement()
    })

    it('marks the button busy while saving, without disabling it (focus stays)', () => {
      render(<FavoriteButton isFavorite onToggle={() => {}} isPending />)
      const button = screen.getByRole('button', { name: 'Usuń z ulubionych' })
      expect(button).toHaveAttribute('aria-busy', 'true')
      expect(button).toBeEnabled()
    })

    it('ignores a click while saving (button stays enabled and focused)', () => {
      const onToggle = vi.fn()
      render(<FavoriteButton isFavorite onToggle={onToggle} isPending />)
      const button = screen.getByRole('button')
      button.focus()

      fireEvent.click(button)
      fireEvent.keyDown(button, { key: 'Enter' })
      expect(onToggle).not.toHaveBeenCalled()
      expect(button).toHaveFocus()
    })

    it('announces the result only once the save has ended, for adding and removing', () => {
      const { finish } = renderSaving()
      const status = screen.getByRole('status')
      expect(status).toBeEmptyDOMElement()

      fireEvent.click(screen.getByRole('button'))
      expect(screen.getByRole('button')).toHaveAttribute('aria-busy', 'true')
      expect(status).toBeEmptyDOMElement()
      finish(true)
      expect(status).toHaveTextContent('Dodano do ulubionych.')

      fireEvent.click(screen.getByRole('button'))
      finish(true)
      expect(status).toHaveTextContent('Usunięto z ulubionych.')
    })

    it('shows the Polish error and no success after a rollback; a click retries', () => {
      const { finish } = renderSaving()
      fireEvent.click(screen.getByRole('button'))
      finish(false)

      expect(screen.getByRole('button', { name: 'Dodaj do ulubionych' })).toHaveAttribute('aria-pressed', 'false')
      expect(screen.getByRole('status')).toHaveTextContent('Nie udało się zapisać.')
      expect(screen.getByRole('status')).not.toHaveTextContent('Usunięto')

      fireEvent.click(screen.getByRole('button'))
      finish(true)
      expect(screen.getByRole('status')).toHaveTextContent('Dodano do ulubionych.')
    })

    it('drops an old success message when the state later changes elsewhere', () => {
      const { finish, sync } = renderSaving()
      fireEvent.click(screen.getByRole('button'))
      finish(true)
      expect(screen.getByRole('status')).toHaveTextContent('Dodano do ulubionych.')

      // The listener later reports a removal made on another device.
      sync(false)
      expect(screen.getByRole('button', { name: 'Dodaj do ulubionych' })).toBeInTheDocument()
      expect(screen.getByRole('status')).toBeEmptyDOMElement()

      // …and a later re-add elsewhere is not announced as the user's action either.
      sync(true)
      expect(screen.getByRole('status')).toBeEmptyDOMElement()
    })

    it('never shows a success for a change made elsewhere (Firestore sync, another device)', () => {
      const { rerender } = render(<FavoriteButton isFavorite={false} onToggle={() => {}} />)
      // A guest-like click that changed nothing, then a change arrives from the listener:
      fireEvent.click(screen.getByRole('button'))
      rerender(<FavoriteButton isFavorite onToggle={() => {}} />)
      expect(screen.getByRole('status')).toBeEmptyDOMElement()
    })

    it('offers a retry when the favorites could not be loaded', () => {
      const onRetry = vi.fn()
      render(<FavoriteButton isFavorite={false} onToggle={() => {}} error="Nie udało się wczytać." onRetry={onRetry} />)

      fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }))
      expect(onRetry).toHaveBeenCalledOnce()
    })
  })
})
