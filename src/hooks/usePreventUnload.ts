import { useEffect } from 'react'

/**
 * While `active`, closing or reloading the tab asks the browser's "Leave
 * site?" question: an upload or save in progress would be cut off.
 * (Moving to another page inside the app doesn't stop it.)
 */
export function usePreventUnload(active: boolean): void {
  useEffect(() => {
    if (!active) return

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [active])
}
