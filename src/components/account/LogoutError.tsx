import { cn } from '../../utils/cn'
import { AlertIcon } from '../icons/icons'
import { ACCOUNT_CONTENT } from './accountContent'

interface LogoutErrorProps {
  /** The Polish reason from Firebase, e.g. no connection. */
  message: string
  className?: string
}

/** Shown in the account menu and the drawer when logout fails; the user stays signed in. */
export function LogoutError({ message, className }: LogoutErrorProps) {
  return (
    <div
      role="alert"
      className={cn('flex items-start gap-2.5 rounded-lg bg-danger/8 p-3 text-[13px] leading-[1.45] max-md:text-sm', className)}
    >
      <AlertIcon size={18} className="mt-px shrink-0 text-danger" />
      <p>
        <strong className="text-danger">{ACCOUNT_CONTENT.menu.logoutFailed}</strong> {message}
      </p>
    </div>
  )
}
