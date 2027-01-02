import { useState } from 'react'
import { usePicture } from '../../hooks/usePicture'
import { cn } from '../../utils/cn'
import { initialOf } from '../../utils/profileDisplay'

interface AvatarProps {
  name: string
  url: string | null | undefined
  /** Accessible name of the photo; leave out when the name is written next to it (decorative). */
  label?: string
  className?: string
}

/**
 * Round profile photo (Issue #57) with the initial as a fallback. The size comes
 * from `className` (e.g. `size-9`), so the header, the card and the form share it.
 * A photo that fails to load (e.g. one deleted elsewhere) shows the initial.
 */
export function Avatar({ name, url, label, className }: AvatarProps) {
  // The URL that failed to load; a new URL is tried again (state keyed by the URL).
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const picture = usePicture(url)
  const showPhoto = picture.url !== null && url !== failedUrl
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true }

  return (
    <span
      {...a11y}
      className={cn(
        'inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-sage font-display text-forest ring-1 ring-line',
        className,
      )}
    >
      {showPhoto && picture.url ? (
        <img
          src={picture.url}
          alt=""
          className="size-full object-cover"
          decoding="async"
          onError={() => setFailedUrl(url ?? null)}
        />
      ) : picture.isLoading ? null : (
        <span className="text-[0.45em] leading-none">{initialOf(name)}</span>
      )}
    </span>
  )
}
