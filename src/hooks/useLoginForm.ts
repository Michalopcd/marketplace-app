import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { loginSchema, type LoginValues } from '../utils/authSchemas'
import { useAuth } from './useAuth'
import { useAuthFormSubmit } from './useAuthFormSubmit'

/** LOGIN form state (Issue #24): validated on submit, then again on every change. */
export function useLoginForm() {
  const { login } = useAuth()
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    shouldFocusError: true,
  })

  const submit = useAuthFormSubmit(form, ({ email, password }) => login(email, password))

  return { register: form.register, errors: form.formState.errors, ...submit }
}
