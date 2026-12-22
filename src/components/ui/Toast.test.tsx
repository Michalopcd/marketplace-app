// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useToast } from '../../hooks/useToast'
import { ToastProvider } from './Toast'
import { TOAST_CONTENT, TOAST_DURATION_MS } from './toastContent'
import type { ToastVariant } from './toastContext'

function Trigger({ message, variant }: { message: string; variant?: ToastVariant }) {
  const showToast = useToast()
  return (
    <button type="button" onClick={() => showToast({ message, variant })}>
      Pokaż
    </button>
  )
}

function renderWithToast(message: string, variant?: ToastVariant) {
  render(
    <ToastProvider>
      <Trigger message={message} variant={variant} />
    </ToastProvider>,
  )
  const trigger = screen.getByRole('button', { name: 'Pokaż' })
  trigger.focus()
  fireEvent.click(trigger)
}

describe('ToastProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const politeRegion = () => document.querySelector<HTMLElement>('[aria-live="polite"]')!
  const assertiveRegion = () => document.querySelector<HTMLElement>('[aria-live="assertive"]')!

  it('announces success toasts in a polite live region', () => {
    renderWithToast('Zapisano', 'success')

    expect(within(politeRegion()).getByText('Zapisano')).toBeInTheDocument()
  })

  it('announces error toasts in an assertive live region', () => {
    renderWithToast('Nie udało się', 'error')

    expect(within(assertiveRegion()).getByText('Nie udało się')).toBeInTheDocument()
    expect(within(politeRegion()).queryByText('Nie udało się')).not.toBeInTheDocument()
  })

  it('keeps both live regions on the page before any toast appears', () => {
    render(<ToastProvider>{null}</ToastProvider>)

    expect(politeRegion()).toBeEmptyDOMElement()
    expect(assertiveRegion()).toBeEmptyDOMElement()
  })

  it('adds no empty alert or status roles to the page', () => {
    render(<ToastProvider>{null}</ToastProvider>)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('closes a success toast on its own after the timeout', () => {
    renderWithToast('Zapisano')

    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS - 1))
    expect(screen.getByText('Zapisano')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.queryByText('Zapisano')).not.toBeInTheDocument()
  })

  it('keeps an error toast until the user closes it', () => {
    renderWithToast('Nie udało się', 'error')

    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS * 3))
    expect(screen.getByText('Nie udało się')).toBeInTheDocument()
  })

  it('closes a toast with its close button', () => {
    renderWithToast('Zapisano')

    fireEvent.click(screen.getByRole('button', { name: TOAST_CONTENT.close }))
    expect(screen.queryByText('Zapisano')).not.toBeInTheDocument()
  })

  it('closes a focused toast with Escape', () => {
    renderWithToast('Nie udało się', 'error')

    const close = screen.getByRole('button', { name: TOAST_CONTENT.close })
    close.focus()
    fireEvent.keyDown(close, { key: 'Escape' })
    expect(screen.queryByText('Nie udało się')).not.toBeInTheDocument()
  })

  it('moves focus to the next toast when a focused toast is closed', () => {
    renderWithToast('Pierwszy', 'error')
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż' }))

    const [first, second] = screen.getAllByRole('button', { name: TOAST_CONTENT.close })
    first.focus()
    fireEvent.keyDown(first, { key: 'Escape' })

    expect(screen.getAllByRole('button', { name: TOAST_CONTENT.close })).toHaveLength(1)
    expect(second).toHaveFocus()
  })

  it('moves focus to the main content when the last focused toast is closed', () => {
    render(
      <ToastProvider>
        <main id="main-content" tabIndex={-1}>
          <Trigger message="Zapisano" />
        </main>
      </ToastProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż' }))

    const close = screen.getByRole('button', { name: TOAST_CONTENT.close })
    close.focus()
    fireEvent.click(close)

    expect(screen.getByRole('main')).toHaveFocus()
  })

  it('pauses the timeout while the pointer is over the toast', () => {
    renderWithToast('Zapisano')
    const toast = screen.getByText('Zapisano').closest('[data-toast]') as HTMLElement

    fireEvent.mouseEnter(toast)
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS * 2))
    expect(screen.getByText('Zapisano')).toBeInTheDocument()

    fireEvent.mouseLeave(toast)
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS))
    expect(screen.queryByText('Zapisano')).not.toBeInTheDocument()
  })

  const toastOf = (text: string) => screen.getByText(text).closest<HTMLElement>('[data-toast]')!

  it('stops the countdown on hover and resumes it with the time left', () => {
    renderWithToast('Zapisano')

    act(() => vi.advanceTimersByTime(4000))
    fireEvent.mouseEnter(toastOf('Zapisano'))
    act(() => vi.advanceTimersByTime(10_000))
    expect(screen.getByText('Zapisano')).toBeInTheDocument()

    fireEvent.mouseLeave(toastOf('Zapisano'))
    act(() => vi.advanceTimersByTime(1999))
    expect(screen.getByText('Zapisano')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.queryByText('Zapisano')).not.toBeInTheDocument()
  })

  it('keeps the time left across several pauses', () => {
    renderWithToast('Zapisano')

    for (let i = 0; i < 3; i++) {
      act(() => vi.advanceTimersByTime(1000))
      fireEvent.mouseEnter(toastOf('Zapisano'))
      act(() => vi.advanceTimersByTime(5000))
      fireEvent.mouseLeave(toastOf('Zapisano'))
    }
    act(() => vi.advanceTimersByTime(2999))
    expect(screen.getByText('Zapisano')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.queryByText('Zapisano')).not.toBeInTheDocument()
  })

  it('stops the countdown while keyboard focus is inside and resumes it on leaving', () => {
    renderWithToast('Zapisano')
    const trigger = screen.getByRole('button', { name: 'Pokaż' })
    const close = screen.getByRole('button', { name: TOAST_CONTENT.close })

    act(() => vi.advanceTimersByTime(5000))
    fireEvent.focus(close)
    act(() => vi.advanceTimersByTime(10_000))
    expect(screen.getByText('Zapisano')).toBeInTheDocument()

    fireEvent.blur(close, { relatedTarget: trigger })
    act(() => vi.advanceTimersByTime(999))
    expect(screen.getByText('Zapisano')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.queryByText('Zapisano')).not.toBeInTheDocument()
  })

  it('stays paused while focused even after the pointer leaves', () => {
    renderWithToast('Zapisano')
    const close = screen.getByRole('button', { name: TOAST_CONTENT.close })

    fireEvent.mouseEnter(toastOf('Zapisano'))
    fireEvent.focus(close)
    fireEvent.mouseLeave(toastOf('Zapisano'))
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS * 2))

    expect(screen.getByText('Zapisano')).toBeInTheDocument()
  })

  it('shows success and error toasts at the same time; only the success one closes itself', () => {
    render(
      <ToastProvider>
        <Trigger message="Zapisano" variant="success" />
        <Trigger message="Nie udało się" variant="error" />
      </ToastProvider>,
    )
    const [showSuccess, showError] = screen.getAllByRole('button', { name: 'Pokaż' })
    fireEvent.click(showSuccess)
    fireEvent.click(showError)

    expect(within(politeRegion()).getByText('Zapisano')).toBeInTheDocument()
    expect(within(assertiveRegion()).getByText('Nie udało się')).toBeInTheDocument()

    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS))
    expect(screen.queryByText('Zapisano')).not.toBeInTheDocument()
    expect(screen.getByText('Nie udało się')).toBeInTheDocument()
  })

  it('moves focus through the remaining toasts in order while closing them one by one', () => {
    render(
      <ToastProvider>
        <main id="main-content" tabIndex={-1}>
          <Trigger message="Błąd" variant="error" />
          <Trigger message="Sukces" variant="success" />
        </main>
      </ToastProvider>,
    )
    const [showError, showSuccess] = screen.getAllByRole('button', { name: 'Pokaż' })
    fireEvent.click(showSuccess)
    fireEvent.click(showError)

    // Errors come first on the page, then the other toasts.
    const closeButtons = () => screen.getAllByRole('button', { name: TOAST_CONTENT.close })
    expect(closeButtons().map((b) => b.closest('[data-toast]')?.textContent)).toEqual(['Błąd', 'Sukces'])

    closeButtons()[0].focus()
    fireEvent.keyDown(closeButtons()[0], { key: 'Escape' })
    expect(closeButtons()).toHaveLength(1)
    expect(closeButtons()[0]).toHaveFocus()
    expect(closeButtons()[0].closest('[data-toast]')).toHaveTextContent('Sukces')

    fireEvent.click(closeButtons()[0])
    expect(screen.queryByRole('button', { name: TOAST_CONTENT.close })).not.toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveFocus()
  })

  it('does not move focus to a new toast', () => {
    renderWithToast('Zapisano')

    expect(screen.getByRole('button', { name: 'Pokaż' })).toHaveFocus()
  })

  it('stacks several toasts', () => {
    renderWithToast('Pierwszy')
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż' }))

    expect(screen.getAllByText('Pierwszy')).toHaveLength(2)
  })
})
