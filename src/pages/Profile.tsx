import { useId } from 'react'
import { ACCOUNT_CONTENT as C } from '../components/account/accountContent'
import { AlertIcon } from '../components/icons/icons'
import { Container } from '../components/ui/Container'
import { Eyebrow } from '../components/ui/Eyebrow'
import { useAuth } from '../hooks/useAuth'
import { accountName } from '../utils/accountName'
import { PROFILE_UPDATE_ERROR_MESSAGE } from '../utils/authErrors'
import { cn } from '../utils/cn'
import { APP_NAME } from '../utils/constants'

/**
 * "Moje konto" (Issue #25, Makiety B): the signed-in user's name and e-mail. Rendered
 * behind ProtectedRoute, so `user` is set. The e-mail is private (`User`, not
 * `PublicUser`): this page only ever shows the owner's own account.
 */
export function Profile() {
  const { user, error } = useAuth()
  const dataTitleId = useId()

  if (!user) return null

  const name = accountName(user)
  // Only the registration warning belongs here; other auth errors are shown where they happen.
  const nameNotSaved = error === PROFILE_UPDATE_ERROR_MESSAGE

  return (
    <div className="bg-cream">
      <title>{`${C.title} – ${APP_NAME}`}</title>
      <Container className="py-10 md:pt-18 md:pb-20">
        <div className="max-w-[720px]">
          <Eyebrow>{C.eyebrow}</Eyebrow>
          <h1 className="mt-3.5 font-display text-[34px] leading-[1.05] tracking-[-0.02em] md:mt-4 md:text-5xl">
            {C.title}
          </h1>
          <p className="mt-2.5 text-sm text-muted md:mt-3 md:text-[15px]">{C.lead}</p>

          {nameNotSaved && (
            <div
              role="status"
              className="mt-6 flex items-start gap-2.5 rounded-xl border border-sun bg-sun/20 p-3.5 text-sm leading-relaxed md:mt-8 md:gap-3 md:px-[18px] md:py-4"
            >
              <AlertIcon className="mt-0.5 shrink-0" />
              <p>{PROFILE_UPDATE_ERROR_MESSAGE}</p>
            </div>
          )}

          <section
            aria-labelledby={dataTitleId}
            className="mt-5 rounded-2xl border border-line bg-white p-5 md:mt-6 md:p-8"
          >
            <h2 id={dataTitleId} className="text-[17px] font-bold md:text-lg">
              {C.dataTitle}
            </h2>
            {/* Label above value on phones; two columns from md. */}
            <dl className="mt-3.5 text-[15px] md:mt-5 md:grid md:grid-cols-[160px_minmax(0,1fr)]">
              <dt className="border-t border-line pt-3.5 text-[13px] font-bold text-muted md:py-4">{C.nameLabel}</dt>
              <dd
                className={cn(
                  'mt-1 pb-3.5 md:mt-0 md:border-t md:border-line md:py-4',
                  name ? 'font-semibold' : 'text-muted',
                )}
              >
                {name ?? C.noName}
              </dd>
              <dt className="border-t border-line pt-3.5 text-[13px] font-bold text-muted md:py-4">{C.emailLabel}</dt>
              <dd className="mt-1 [overflow-wrap:anywhere] md:mt-0 md:border-t md:border-line md:py-4">
                <span className="font-semibold">{user.email ?? C.noEmail}</span>
                <span className="mt-1 block text-[13px] text-muted">{C.emailNote}</span>
              </dd>
            </dl>
          </section>
        </div>
      </Container>
    </div>
  )
}
