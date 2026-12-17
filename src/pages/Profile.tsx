import { useEffect, useId, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { ProfileRepairNotice } from '../components/account/ProfileRepairNotice'
import { AlertIcon, CheckIcon } from '../components/icons/icons'
import { DELETE_LISTING_CONTENT } from '../components/listing-form/listingFormContent'
import { MyListingsSection } from '../components/profile/MyListingsSection'
import { ProfileCard } from '../components/profile/ProfileCard'
import { PROFILE_CONTENT as C } from '../components/profile/profileContent'
import { Container } from '../components/ui/Container'
import { Eyebrow } from '../components/ui/Eyebrow'
import { useAuth } from '../hooks/useAuth'
import { useOwnProfile } from '../hooks/useOwnProfile'
import { accountNoticeOf, type AccountNotice } from '../utils/accountNotice'
import { APP_NAME } from '../utils/constants'

const NOTICE_TEXT: Record<AccountNotice, string> = {
  listingDeleted: DELETE_LISTING_CONTENT.deleted,
  profileSaved: C.notices.profileSaved,
  profileSavedSessionFailed: C.notices.profileSavedSessionFailed,
}

/**
 * PROFILE (Issue #57): the user's public profile, "Moje ogłoszenia" and the
 * private account data. The profile is read on every visit (D6); the listings
 * are live. Keeps the profile repair (#35) and the one-time notices (#40, #57).
 */
export function Profile() {
  const { user, profileStatus } = useAuth()
  // Read only once the session's profile check is done: right after logging in
  // the document may not exist yet (it is created or repaired then, #35).
  const isProfileChecked = profileStatus === 'ready'
  const own = useOwnProfile(isProfileChecked ? (user?.uid ?? null) : null)
  const isLoading = own.isLoading || profileStatus === 'unknown' || profileStatus === 'checking'
  const { profile, error, retry } = own
  const accountTitleId = useId()
  const location = useLocation()
  const navigate = useNavigate()

  // A one-time notice for this visit only: kept in state, then dropped from the
  // history entry so a reload doesn't repeat it.
  const [notice] = useState(() => accountNoticeOf(location.state))
  // The text goes in once that entry is replaced, into a live region already on
  // the page: screen readers skip a region inserted with its text.
  const showNotice = notice !== null && accountNoticeOf(location.state) === null

  useEffect(() => {
    if (accountNoticeOf(location.state) !== null) {
      navigate(location.pathname, { replace: true, state: null })
    }
  }, [location.state, location.pathname, navigate])

  if (!user) return null

  const showRepair =
    profileStatus === 'error' || profileStatus === 'missing' || profileStatus === 'repairing'
  const isWarning = notice === 'profileSavedSessionFailed'

  return (
    <div className="bg-cream">
      <title>{`${C.title} – ${APP_NAME}`}</title>
      <Container className="py-10 md:pt-18 md:pb-20">
        <Eyebrow>{C.eyebrow}</Eyebrow>
        <h1 className="mt-3.5 font-display text-[34px] leading-[1.05] tracking-[-0.02em] md:mt-4 md:text-5xl">
          {C.title}
        </h1>
        <p className="mt-2.5 text-sm text-muted md:mt-3 md:text-[15px]">{C.lead}</p>

        <div role="status">
          {showNotice && notice && (
            <p
              className={
                isWarning
                  ? 'mt-5 flex items-start gap-2.5 rounded-xl border border-sun bg-sun/15 px-4 py-3.5 text-sm md:mt-6'
                  : 'mt-5 flex items-center gap-2.5 rounded-xl border border-line bg-white px-4 py-3.5 text-sm font-semibold md:mt-6'
              }
            >
              {isWarning ? (
                <AlertIcon size={18} className="mt-px shrink-0" />
              ) : (
                <CheckIcon size={18} className="shrink-0 text-forest" />
              )}
              {NOTICE_TEXT[notice]}
            </p>
          )}
        </div>

        {showRepair && <ProfileRepairNotice />}

        <ProfileCard profile={profile} isLoading={isLoading} error={error} onRetry={retry} />

        <MyListingsSection uid={user.uid} />

        <section
          aria-labelledby={accountTitleId}
          className="mt-8 rounded-2xl border border-line bg-white p-5 md:mt-10 md:p-8"
        >
          <h2 id={accountTitleId} className="text-[17px] font-bold md:text-lg">
            {C.account.title}
          </h2>
          <dl className="mt-3.5 text-[15px] md:mt-5 md:grid md:grid-cols-[160px_minmax(0,1fr)]">
            <dt className="border-t border-line pt-3.5 text-[13px] font-bold text-muted md:py-4">{C.account.emailLabel}</dt>
            <dd className="mt-1 [overflow-wrap:anywhere] md:mt-0 md:border-t md:border-line md:py-4">
              <span className="font-semibold">{user.email ?? '—'}</span>
              <span className="mt-1 block text-[13px] text-muted">{C.account.emailNote}</span>
            </dd>
          </dl>
        </section>
      </Container>
    </div>
  )
}
