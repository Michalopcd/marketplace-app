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
      <footer>
        <a href="/">Strona główna</a>
      </footer>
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

  // A quick Tab moves focus on before the frame runs. The old field is above the screen by
  // then, and scrolling back to it took the newly focused element off the screen.
  it.each([
    ['the footer', () => screen.getByRole('link', { name: 'Strona główna' })],
    ['a dialog', () => screen.getByRole('button', { name: 'Usuń' })],
  ])('drops the planned scroll when focus has already moved on to %s', (_, next) => {
    const field = screen.getByLabelText('Imię')
    vi.spyOn(field, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -900, 300, 48))
    fireEvent.focusIn(field)
    focusAt(next(), 400)
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it('drops the planned scroll when a mouse button is pressed before it runs', () => {
    const field = screen.getByLabelText('Imię')
    vi.spyOn(field, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 49, 300, 48))
    fireEvent.focusIn(field)
    fireEvent.pointerDown(document.body)
    vi.advanceTimersToNextFrame()
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it('ignores the header itself, <main> and dialogs, which lie over the page', () => {
    focusAt(screen.getByRole('button', { name: 'Menu' }), 10)
    focusAt(screen.getByRole('main'), 0)
    focusAt(screen.getByRole('button', { name: 'Usuń' }), 10)
    expect(scrollIntoView).not.toHaveBeenCalled()
  })
})
