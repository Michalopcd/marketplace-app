import { useEffect, useRef, type RefObject } from 'react'

/**
 * `current` is true while the component is mounted. Async hooks check it so
 * that an operation finishing after the user left the page doesn't update
 * state that nobody shows any more. Set in the effect, so it also stays
 * correct under Strict Mode's mount → unmount → mount.
 */
export function useMountedRef(): RefObject<boolean> {
  const mountedRef = useRef(false)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  return mountedRef
}
