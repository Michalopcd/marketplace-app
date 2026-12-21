import { useId } from 'react'
import type { PublicUser } from '../../types/user'
import { PATHS } from '../../utils/paths'
import { memberSince } from '../../utils/profileDisplay'
import { PinIcon, PencilIcon } from '../icons/icons'
import { Button } from '../ui/Button'
import { ButtonLink } from '../ui/ButtonLink'
import { Avatar } from './Avatar'
import { PROFILE_CONTENT } from './profileContent'

const C = PROFILE_CONTENT.card

interface ProfileCardProps {
  profile: PublicUser | null
  isLoading: boolean
  error: string | null
  onRetry: () => void
}

/** The public face of the signed-in user on PROFILE (Issue #57): photo, name, location, bio. */
export function ProfileCard({ profile, isLoading, error, onRetry }: ProfileCardProps) {
  const titleId = useId()

  if (isLoading) {
    return (
      <section aria-busy="true" aria-label={C.loading} className="mt-5 rounded-2xl border border-line bg-white p-5 md:mt-6 md:p-8">
        <div className="flex items-center gap-4">
          <span className="size-[72px] shrink-0 animate-shimmer rounded-full bg-skeleton md:size-24" />
          <div className="grid flex-1 gap-2.5">
            <span className="h-7 w-3/5 animate-shimmer rounded-lg bg-skeleton" />
            <span className="h-3.5 w-2/5 animate-shimmer rounded-lg bg-skeleton" />
          </div>
        </div>
      </section>
    )
  }

  if (error) {
    return (
      <div role="alert" className="mt-5 rounded-2xl border border-danger/30 bg-danger/5 p-5 md:mt-6 md:p-6">
        <p className="font-bold text-danger">{C.errorTitle}</p>
        <p className="mt-1.5 text-sm">{C.errorMessage}</p>
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-4">
          {C.retry}
        </Button>
      </div>
    )
  }

  // No profile before the session check is done: ProfileRepairNotice above explains
  // and repairs a missing document. After it, useOwnProfile reports one as an error (#71).
  if (!profile) return null

  return (
    <section
      aria-labelledby={titleId}
      className="mt-5 grid gap-5 rounded-2xl border border-line bg-white p-5 md:mt-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-start md:p-8"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-4 md:gap-5">
          <Avatar
            name={profile.name}
            url={profile.avatarUrl}
            label={C.photoOf(profile.name)}
            className="size-[72px] text-[72px] ring-4 ring-white md:size-24 md:text-[96px]"
          />
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-[28px] leading-[1.1] [overflow-wrap:anywhere] md:text-[34px]">
              {profile.name}
            </h2>
            <p className="mt-1.5 flex flex-wrap gap-x-3.5 gap-y-1 text-[13px] text-muted">
              {profile.location && (
                <span className="inline-flex items-center gap-1">
                  <PinIcon size={14} />
                  {profile.location}
                </span>
              )}
              {memberSince(profile.createdAt) && <span>{C.memberSince(memberSince(profile.createdAt))}</span>}
            </p>
          </div>
        </div>
        <p
          className={
            profile.bio
              ? 'mt-4 max-w-[62ch] text-[15px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]'
              : 'mt-4 max-w-[62ch] text-[15px] text-muted italic'
          }
        >
          {profile.bio || C.noBio}
        </p>
      </div>
      <ButtonLink to={PATHS.editProfile} size="sm" className="max-md:w-full">
        <PencilIcon />
        {C.edit}
      </ButtonLink>
    </section>
  )
}
