import { useState, type KeyboardEvent, type ReactNode } from 'react'
import type { ListingImage } from '../../types/listing'
import { cn } from '../../utils/cn'
import { ChevronLeftIcon, ChevronRightIcon } from '../icons/icons'
import { PRODUCT_DETAILS, photoLabel, thumbnailLabel } from './productDetailsContent'

interface Props {
  images: readonly ListingImage[]
  /** Listing title, used for the photos' alt text. */
  title: string
  /** Shown on top of the main photo, e.g. the "Sprzedane" badge. */
  overlay?: ReactNode
}

const arrowClassName =
  'absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink shadow-soft transition-colors hover:bg-white hover:text-forest'

/**
 * Product photos: the main photo (4:5, never distorted), thumbnails, previous/next
 * buttons and ←/→ keys. With one photo there are no controls at all. The page
 * remounts it per listing (`key`), so the first photo is shown for every product.
 */
export function Gallery({ images, title, overlay }: Props) {
  const [activeIndex, setActiveIndex] = useState(0)
  const total = images.length
  const hasControls = total > 1

  const show = (index: number) => setActiveIndex((index + total) % total)

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!hasControls) return
    if (event.key === 'ArrowRight') show(activeIndex + 1)
    else if (event.key === 'ArrowLeft') show(activeIndex - 1)
  }

  return (
    <section aria-label={PRODUCT_DETAILS.gallery} onKeyDown={handleKeyDown} className="min-w-0">
      <div className="relative">
        <img
          src={images[activeIndex]?.url}
          alt={hasControls ? `${title} - ${photoLabel(activeIndex, total).toLowerCase()}` : title}
          width={images[activeIndex]?.width ?? 640}
          height={images[activeIndex]?.height ?? 800}
          decoding="async"
          className="block aspect-[4/5] w-full bg-surface object-cover"
        />
        {overlay}

        {hasControls && (
          <>
            <button
              type="button"
              onClick={() => show(activeIndex - 1)}
              aria-label={PRODUCT_DETAILS.previousPhoto}
              className={cn(arrowClassName, 'left-3.5')}
            >
              <ChevronLeftIcon />
            </button>
            <button
              type="button"
              onClick={() => show(activeIndex + 1)}
              aria-label={PRODUCT_DETAILS.nextPhoto}
              className={cn(arrowClassName, 'right-3.5')}
            >
              <ChevronRightIcon />
            </button>
            <span
              aria-hidden="true"
              className="absolute right-3.5 bottom-3.5 rounded-full bg-ink/70 px-2.5 py-1 text-xs font-semibold text-white"
            >
              {activeIndex + 1} / {total}
            </span>
            <p role="status" className="sr-only">
              {photoLabel(activeIndex, total)}
            </p>
          </>
        )}
      </div>

      {hasControls && (
        // p-0.5 keeps the active outline and focus ring inside the scroll box.
        <ul className="mt-3.5 flex gap-2.5 overflow-x-auto p-0.5">
          {images.map((img, index) => (
            <li key={img.id} className="shrink-0">
              <button
                type="button"
                onClick={() => show(index)}
                aria-label={thumbnailLabel(index, total)}
                aria-current={index === activeIndex ? 'true' : undefined}
                className={cn(
                  'block w-[68px] transition-opacity md:w-[84px]',
                  index === activeIndex
                    ? 'outline-2 outline-offset-2 outline-forest'
                    : 'opacity-80 hover:opacity-100',
                )}
              >
                <img
                  src={img.thumbUrl}
                  alt=""
                  width={img.width}
                  height={img.height}
                  loading="lazy"
                  decoding="async"
                  className="block aspect-[4/5] w-full bg-surface object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
