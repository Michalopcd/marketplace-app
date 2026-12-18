import type { ComponentProps } from 'react'
import { buttonClassName, type ButtonStyleOptions } from './buttonStyles'
import { LoadingSpinner } from './LoadingSpinner'

/** `ComponentProps<'button'>` includes `ref` (React 19), e.g. to focus a dialog's button. */
type ButtonProps = ComponentProps<'button'> &
  ButtonStyleOptions & {
    /** Disables the button and shows a spinner while loading. */
    isLoading?: boolean
  }

export function Button({
  variant,
  size,
  fullWidth,
  className,
  isLoading = false,
  disabled,
  type = 'button',
  children,
  'aria-busy': ariaBusy,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || isLoading}
      // A caller may mark it busy without disabling it (e.g. a favorite being saved).
      aria-busy={isLoading || ariaBusy || undefined}
      className={buttonClassName({ variant, size, fullWidth, className })}
    >
      {isLoading && <LoadingSpinner size="sm" decorative />}
      {children}
    </button>
  )
}
