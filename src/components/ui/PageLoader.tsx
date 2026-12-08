import { LoadingSpinner } from './LoadingSpinner'

interface PageLoaderProps {
  /** Announced to screen readers, e.g. "Ładowanie strony…". */
  label: string
}

/** Centered spinner in place of a page's content (lazy pages, session check). */
export function PageLoader({ label }: PageLoaderProps) {
  return (
    <div className="flex min-h-80 items-center justify-center text-forest">
      <LoadingSpinner label={label} />
    </div>
  )
}
