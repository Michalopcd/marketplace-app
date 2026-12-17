import { Link } from 'react-router'
import { ProfileRepairNotice } from '../components/account/ProfileRepairNotice'
import { ArrowLeftIcon } from '../components/icons/icons'
import { EditProfileForm } from '../components/profile/EditProfileForm'
import { PROFILE_CONTENT } from '../components/profile/profileContent'
import { Container } from '../components/ui/Container'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { PageLoader } from '../components/ui/PageLoader'
import { useAuth } from '../hooks/useAuth'
import { useOwnProfile } from '../hooks/useOwnProfile'
import { APP_NAME } from '../utils/constants'
import { PATHS } from '../utils/paths'

const C = PROFILE_CONTENT.edit

/**
 * EDIT PROFILE (Issue #57), behind ProtectedRoute: the form starts from the
 * profile read from Firestore, so it always edits the saved values.
 */
export function EditProfile() {
  const { user, profileStatus } = useAuth()
  // As on PROFILE: read once the session's profile check is done (#35).
  const own = useOwnProfile(profileStatus === 'ready' ? (user?.uid ?? null) : null)
  const isLoading = own.isLoading || profileStatus === 'unknown' || profileStatus === 'checking'
  const { profile, error, retry } = own

  if (!user) return null

  return (
    <div className="bg-cream">
      <title>{`${C.title} – ${APP_NAME}`}</title>
      <Container className="py-10 md:pt-14 md:pb-20">
        <Link
          to={PATHS.profile}
          className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-forest hover:text-forest-dark"
        >
          <ArrowLeftIcon size={18} />
          {C.back}
        </Link>
        <h1 className="mt-3 font-display text-[34px] leading-[1.05] tracking-[-0.02em] md:text-5xl">{C.title}</h1>
        <p className="mt-2.5 max-w-[62ch] text-sm text-muted md:text-[15px]">{C.lead}</p>

        {/* No profile document to edit yet: repair it here (#35), the link above goes back. */}
        {(profileStatus === 'missing' || profileStatus === 'error' || profileStatus === 'repairing') && (
          <ProfileRepairNotice />
        )}
        {isLoading && <PageLoader label={C.loading} />}
        {error && (
          <ErrorMessage
            title={PROFILE_CONTENT.card.errorTitle}
            message={C.loadError}
            onRetry={retry}
            className="mt-6"
          />
        )}
        {profile && <EditProfileForm key={user.uid} uid={user.uid} profile={profile} />}
      </Container>
    </div>
  )
}
