import { PRODUCT_DETAILS } from './productDetailsContent'

const shimmer =
  'block animate-shimmer motion-reduce:animate-none bg-[linear-gradient(90deg,var(--color-skeleton)_25%,var(--color-skeleton-highlight)_50%,var(--color-skeleton)_75%)] bg-[length:200%_100%]'

/** Loading placeholder with the page's footprint (gallery + details), hidden from AT. */
export function ProductDetailsSkeleton() {
  return (
    <>
      <p role="status" className="sr-only">
        {PRODUCT_DETAILS.loading}
      </p>
      <div
        aria-hidden="true"
        className="grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14"
      >
        <div>
          <span className={`${shimmer} aspect-[4/5]`} />
          <span className="mt-3.5 flex gap-2.5">
            {[0, 1, 2].map((key) => (
              <span key={key} className={`${shimmer} aspect-[4/5] w-[68px] md:w-[84px]`} />
            ))}
          </span>
        </div>
        <div>
          <span className={`${shimmer} h-2.5 w-2/5`} />
          <span className={`${shimmer} mt-3.5 h-9 w-5/6`} />
          <span className={`${shimmer} mt-3.5 h-7 w-1/3`} />
          <span className={`${shimmer} mt-5 h-6 w-3/5`} />
          <span className={`${shimmer} mt-7 h-12`} />
          <span className={`${shimmer} mt-2.5 h-12`} />
          <span className={`${shimmer} mt-8 h-24`} />
        </div>
      </div>
    </>
  )
}
