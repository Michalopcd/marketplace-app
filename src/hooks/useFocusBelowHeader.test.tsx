// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFocusBelowHeader } from './useFocusBelowHeader'

const HEADER_BOTTOM = 61
const scrollIntoView = vi.fn()

function Page() {
  useFocusBelowHeader()
  return (
    <>
      <header>
        <button>Menu</button>
      </header>
      <main tabIndex={-1}>
        <input aria-label="Imię" />
        <dialog open>
          <button>Usuń</button>
        </dialog>
      </main>
    </>
  )
}

/** Focuses `element` after placing its top edge at `top` px, and lets the next frame run. */
function focusAt(element: HTMLElement, top: number) {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, 300, 48))
  fireEvent.focusIn(element)
  vi.advanceTimersToNextFrame()
}

beforeEach(() => {
  vi.useFakeTimers()
  scrollIntoView.mockClear()
  // jsdom has neither layout nor scrollIntoView.
  Element.prototype.scrollIntoView = scrollIntoView
  render(<Page />)
  vi.spyOn(screen.getByRole('banner'), 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 375, HEADER_BOTTOM))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('useFocusBelowHeader (Issue #83)', () => {
  it('scrolls a focused field out from under the header (WebKit leaves it there)', () => {
    focusAt(screen.getByLabelText('Imię'), 49)
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' })
    expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByLabelText('Imię'))
  })

  it('leaves the page alone when the field is already below the header', () => {
    focusAt(screen.getByLabelText('Imię'), HEADER_BOTTOM)
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it('does not move the page under a pressed mouse button, or the click would miss', () => {
    const field = screen.getByLabelText('Imię')
    fireEvent.pointerDown(field)
    focusAt(field, 49)
    expect(scrollIntoView).not.toHaveBeenCalled()

    // Released: the focus set by a failed save, after the click on "Zapisz", counts again.
    fireEvent.pointerUp(field)
    focusAt(field, 49)
    expect(scrollIntoView).toHaveBeenCalledOnce()
  })

  it('ignores the header itself, <main> and dialogs, which lie over the page', () => {
    focusAt(screen.getByRole('button', { name: 'Menu' }), 10)
    focusAt(screen.getByRole('main'), 0)
    focusAt(screen.getByRole('button', { name: 'Usuń' }), 10)
    expect(scrollIntoView).not.toHaveBeenCalled()
  })
})
