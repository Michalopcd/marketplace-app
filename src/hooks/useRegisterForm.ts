import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { registerSchema, type RegisterValues } from '../utils/authSchemas'
import { useAuth } from './useAuth'
import { useAuthFormSubmit } from './useAuthFormSubmit'

/**
 * REGISTER form state (Issue #24). A `profileError` (account created, name not saved)
 * is not a form error: registerUser keeps it in the auth state for the profile page.
 */
export function useRegisterForm() {
  const { register: registerAccount } = useAuth()
  const form = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: '', email: '', password: '', confirmPassword: '' },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    shouldFocusError: true,
  })

  const submit = useAuthFormSubmit(form, ({ name, email, password }) =>
    registerAccount(name, email, password),
  )

  return { register: form.register, errors: form.formState.errors, ...submit }
}
