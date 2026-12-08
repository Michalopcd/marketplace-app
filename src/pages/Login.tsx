import { Link, useLocation } from 'react-router'
import { AUTH_CONTENT } from '../components/auth/authContent'
import { AuthForm } from '../components/auth/AuthForm'
import { AuthLayout } from '../components/auth/AuthLayout'
import { FormField } from '../components/auth/FormField'
import { GuestOnly } from '../components/auth/GuestOnly'
import { useLoginForm } from '../hooks/useLoginForm'
import { APP_NAME } from '../utils/constants'
import { PATHS } from '../utils/paths'
import { getReturnTo } from '../utils/returnLocation'

const C = AUTH_CONTENT.login

function LoginForm() {
  const { state } = useLocation()
  const { register, errors, onSubmit, isSubmitting, serverError } = useLoginForm()

  return (
    <AuthForm
      title={C.title}
      lead={C.lead}
      serverError={serverError}
      isSubmitting={isSubmitting}
      submitLabel={C.submit}
      submittingLabel={C.submitting}
      onSubmit={onSubmit}
      footer={
        <>
          {C.switchText}{' '}
          {/* The return target travels on, in case the user signs in after all. */}
          <Link to={PATHS.register} state={state} className="font-bold text-forest underline underline-offset-3">
            {C.switchLink}
          </Link>
        </>
      }
    >
      <FormField
        label={AUTH_CONTENT.fields.email}
        type="email"
        autoComplete="email"
        registration={register('email')}
        error={errors.email?.message}
      />
      <FormField
        label={AUTH_CONTENT.fields.password}
        type="password"
        autoComplete="current-password"
        registration={register('password')}
        error={errors.password?.message}
      />
    </AuthForm>
  )
}

/**
 * LOGIN (Issue #24). After signing in, the user goes back to the page passed in
 * `state.from` (validated against open redirects), otherwise to the home page.
 */
export function Login() {
  const { state } = useLocation()

  return (
    <>
      <title>{`${C.title} – ${APP_NAME}`}</title>
      <GuestOnly redirectTo={getReturnTo(state, PATHS.home)}>
        <AuthLayout eyebrow={C.aside.eyebrow} title={C.aside.title} text={C.aside.text}>
          <LoginForm />
        </AuthLayout>
      </GuestOnly>
    </>
  )
}
