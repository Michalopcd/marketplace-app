import { useEffect } from 'react'

/**
 * Keeps the focused element in <main> out from under the sticky phone header
 * (Issue #83, WCAG 2.4.11). Browsers scroll to an element that gets focus, but
 * WebKit (Safari) ignores `scroll-padding` and `scroll-margin` there, so after a
 * failed save the first invalid field ended up behind the header.
 * `scrollIntoView` respects both. From `md` the header scrolls away with the
 * page, so nothing in <main> is ever above its bottom edge while it is on screen.
 */
export function useFocusBelowHeader(): void {
  useEffect(() => {
    let frame = 0
    // A mouse press focuses the element at once: scrolling before the button is
    // released would move the element away and lose the click.
    let isPressed = false
    const onPress = () => {
      isPressed = true
      cancelAnimationFrame(frame)
    }
    const onRelease = () => {
      isPressed = false
    }
    const onFocusIn = ({ target }: FocusEvent) => {
      // Wherever focus goes, the scroll planned for the previous element is out of date:
      // left to run, it pulled the page back and the new element off the screen.
      cancelAnimationFrame(frame)
      if (isPressed) return
      if (!(target instanceof HTMLElement) || !target.matches('main *') || target.closest('dialog, [role="dialog"]')) {
        return
      }
      // The browser's own scroll comes first.
      frame = requestAnimationFrame(() => {
        const header = document.querySelector('header')
        if (!header) return
        if (target.getBoundingClientRect().top < header.getBoundingClientRect().bottom) {
          target.scrollIntoView({ block: 'nearest' })
        }
      })
    }
    document.addEventListener('pointerdown', onPress, true)
    document.addEventListener('pointerup', onRelease, true)
    document.addEventListener('pointercancel', onRelease, true)
    document.addEventListener('focusin', onFocusIn)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', onPress, true)
      document.removeEventListener('pointerup', onRelease, true)
      document.removeEventListener('pointercancel', onRelease, true)
      document.removeEventListener('focusin', onFocusIn)
    }
  }, [])
}
