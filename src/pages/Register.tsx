import { Link, useLocation } from 'react-router'
import { AUTH_CONTENT } from '../components/auth/authContent'
import { AuthForm } from '../components/auth/AuthForm'
import { AuthLayout } from '../components/auth/AuthLayout'
import { FormField } from '../components/auth/FormField'
import { GuestOnly } from '../components/auth/GuestOnly'
import { useRegisterForm } from '../hooks/useRegisterForm'
import { APP_NAME } from '../utils/constants'
import { PATHS } from '../utils/paths'

const C = AUTH_CONTENT.register
const F = AUTH_CONTENT.fields

function RegisterForm() {
  const { state } = useLocation()
  const { register, errors, onSubmit, isSubmitting, serverError } = useRegisterForm()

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
          <Link to={PATHS.login} state={state} className="font-bold text-forest underline underline-offset-3">
            {C.switchLink}
          </Link>
        </>
      }
    >
      <FormField
        label={F.name}
        type="text"
        autoComplete="name"
        hint={C.nameHint}
        registration={register('name')}
        error={errors.name?.message}
      />
      <FormField
        label={F.email}
        type="email"
        autoComplete="email"
        hint={C.emailHint}
        registration={register('email')}
        error={errors.email?.message}
      />
      <FormField
        label={F.password}
        type="password"
        autoComplete="new-password"
        hint={C.passwordHint}
        registration={register('password')}
        error={errors.password?.message}
      />
      <FormField
        label={F.confirmPassword}
        type="password"
        autoComplete="new-password"
        registration={register('confirmPassword')}
        error={errors.confirmPassword?.message}
      />
    </AuthForm>
  )
}

/**
 * REGISTER (Issue #24). After the account is created the user goes to the profile
 * page (Issue #25), where a `profileError` warning from the auth state is shown.
 */
export function Register() {
  return (
    <>
      <title>{`${C.title} – ${APP_NAME}`}</title>
      <GuestOnly redirectTo={PATHS.profile}>
        <AuthLayout eyebrow={C.aside.eyebrow} title={C.aside.title} points={C.aside.points}>
          <RegisterForm />
        </AuthLayout>
      </GuestOnly>
    </>
  )
}
