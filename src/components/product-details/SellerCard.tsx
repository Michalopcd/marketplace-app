import { useId, useState } from 'react'
import { usePicture } from '../../hooks/usePicture'
import type { PublicUser } from '../../types/user'
import { formatDate } from '../../utils/formatting'
import { PinIcon } from '../icons/icons'
import { PRODUCT_DETAILS, memberSince } from './productDetailsContent'

interface Props {
  /** Public profile only – the type has no e-mail (CLAUDE.md → PublicUser). */
  seller: PublicUser | null
  isLoading: boolean
  error: string | null
}

const shimmer =
  'block animate-shimmer motion-reduce:animate-none bg-[linear-gradient(90deg,var(--color-skeleton)_25%,var(--color-skeleton-highlight)_50%,var(--color-skeleton)_75%)] bg-[length:200%_100%]'

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

/** The seller's photo; empty while it loads, the initials when there is none. */
function SellerPhoto({ name, avatarUrl }: Pick<PublicUser, 'name' | 'avatarUrl'>) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const picture = usePicture(avatarUrl)

  if (picture.url && avatarUrl !== failedUrl) {
    return (
      <img
        src={picture.url}
        alt=""
        width={52}
        height={52}
        className="size-13 shrink-0 rounded-full object-cover"
        onError={() => setFailedUrl(avatarUrl)}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      className="grid size-13 shrink-0 place-items-center rounded-full bg-sage font-display text-xl text-forest"
    >
      {picture.isLoading ? null : initials(name)}
    </span>
  )
}

export function SellerCard({ seller, isLoading, error }: Props) {
  const headingId = useId()

  return (
    <section
      aria-labelledby={headingId}
      aria-busy={isLoading || undefined}
      className="mt-8 border-t border-line pt-6"
    >
      <h2
        id={headingId}
        className="mb-3 text-[11px] font-bold tracking-[0.14em] text-moss uppercase"
      >
        {PRODUCT_DETAILS.seller}
      </h2>

      {isLoading ? (
        <div aria-hidden="true" className="flex items-center gap-3.5">
          <span className={`${shimmer} size-13 rounded-full`} />
          <span className="flex-1 space-y-2">
            <span className={`${shimmer} h-4 w-1/2`} />
            <span className={`${shimmer} h-3 w-2/3`} />
          </span>
        </div>
      ) : seller ? (
        <>
          <div className="flex items-center gap-3.5">
            <SellerPhoto name={seller.name} avatarUrl={seller.avatarUrl} />
            <div className="min-w-0">
              <p className="text-base font-bold">{seller.name}</p>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                <PinIcon />
                {seller.location} · {memberSince(formatDate(seller.createdAt))}
              </p>
            </div>
          </div>
          {seller.bio && (
            <p className="mt-3.5 text-sm leading-relaxed text-muted">{seller.bio}</p>
          )}
        </>
      ) : (
        <p className="text-sm text-muted">{error ?? PRODUCT_DETAILS.sellerMissing}</p>
      )}
    </section>
  )
}
