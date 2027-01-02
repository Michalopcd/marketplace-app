import { useEffect, useRef, type RefObject } from 'react'

interface Results {
  /** Contains the list of cards; gets the focus itself when there is nothing new. */
  resultsRef: RefObject<HTMLElement | null>
  /** Which results these are: after a change the focus stays where the user put it. */
  criteria: string
  count: number
  isLoadingMore: boolean
  hasMore: boolean
}

/**
 * After "Załaduj więcej", keyboard and screen-reader users continue from the first new card.
 * It also keeps focus off <body> when the button disappears after the last page.
 *
 * @returns Call it when more listings are asked for.
 */
export function useFocusFirstNewCard({ resultsRef, criteria, count, isLoadingMore, hasMore }: Results): () => void {
  // The first card that will be added to these results, until the focus has moved there.
  const pendingFocus = useRef<{ index: number; criteria: string } | null>(null)

  useEffect(() => {
    if (pendingFocus.current === null) return
    const { index } = pendingFocus.current
    if (pendingFocus.current.criteria !== criteria) {
      // Other results since then: the focus stays on the filter that was changed.
      pendingFocus.current = null
    } else if (count > index) {
      pendingFocus.current = null
      const firstNewCard = resultsRef.current?.querySelectorAll('ul > li').item(index)
      firstNewCard?.querySelector<HTMLAnchorElement>('a[href]')?.focus()
    } else if (!isLoadingMore) {
      pendingFocus.current = null
      // Nothing new: the button keeps the focus, unless this was the end and it is gone.
      if (!hasMore) resultsRef.current?.focus()
    }
  }, [resultsRef, criteria, count, isLoadingMore, hasMore])

  return () => {
    pendingFocus.current = { index: count, criteria }
  }
}
