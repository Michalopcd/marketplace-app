import type { ReactNode } from 'react'
import { Navigate } from 'react-router'
import { useAuth } from '../../hooks/useAuth'
import { PageLoader } from '../ui/PageLoader'
import { AUTH_CONTENT } from './authContent'

interface GuestOnlyProps {
  /** Where a signed-in user goes instead (also right after a successful login/registration). */
  redirectTo: string
  children: ReactNode
}

/**
 * Shows the auth forms to signed-out visitors only (Issue #24). While Firebase is
 * restoring the session nothing is decided, so a signed-in user never sees the form.
 * A successful login or registration flips the status and redirects from here.
 */
export function GuestOnly({ redirectTo, children }: GuestOnlyProps) {
  const { status } = useAuth()

  if (status === 'checking') return <PageLoader label={AUTH_CONTENT.checking} />

  if (status === 'authenticated') return <Navigate to={redirectTo} replace />

  return children
}
