import { cn } from '../../utils/cn'

/** `danger` / `dangerSolid`: destructive actions only, e.g. deleting a listing (Makiety C). */
export type ButtonVariant = 'primary' | 'secondary' | 'text' | 'danger' | 'dangerSolid'
/** `lg` is reserved for a page's single main action (e.g. "Kup teraz"). */
export type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonStyleOptions {
  variant?: ButtonVariant
  /** Ignored by the `text` variant, which always sizes to its content. */
  size?: ButtonSize
  fullWidth?: boolean
  /** Extra classes (e.g. margins). Not for overriding base styles – see `cn`. */
  className?: string
}

// `transition` covers colors, shadow and translate, so hover changes animate smoothly.
const base =
  'inline-flex items-center justify-center gap-3 font-bold transition duration-200 ease-out disabled:cursor-not-allowed disabled:opacity-60'

const variants: Record<ButtonVariant, string> = {
  // Figma "sell" button: darker green and a 1px lift on hover (not when disabled).
  primary:
    'rounded-lg border border-forest bg-forest text-white hover:border-forest-dark hover:bg-forest-dark hover:shadow-soft hover:not-disabled:-translate-y-px active:translate-y-0',
  secondary:
    'rounded-lg border border-forest bg-transparent text-forest hover:bg-mint',
  text: 'border-b border-field pb-1 text-forest hover:border-forest',
  // --color-danger on white: 6.3:1 for text, well above 3:1 for the border.
  danger:
    'rounded-lg border border-danger bg-white text-danger hover:bg-danger/8',
  dangerSolid:
    'rounded-lg border border-danger bg-danger text-white hover:brightness-90',
}

const sizes: Record<ButtonSize, string> = {
  sm: 'min-h-11 px-4 text-xs',
  md: 'min-h-12 px-6 text-sm',
  lg: 'min-h-14 px-7 text-base',
}

/** Shared by `Button` and `ButtonLink` so links can look like buttons (e.g. CTAs). */
export function buttonClassName({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className,
}: ButtonStyleOptions = {}): string {
  return cn(
    base,
    variants[variant],
    // Text links size to their content; the 44px touch target comes from line-height + padding.
    variant === 'text' ? 'min-h-11 text-sm' : sizes[size],
    fullWidth && variant !== 'text' && 'w-full',
    className,
  )
}

/**
 * A compact underlined text action, e.g. under a card in "Moje ogłoszenia"
 * (Issue #57): 44 px tall for touch, with the global keyboard focus ring.
 */
export const compactActionClassName =
  'inline-flex min-h-11 items-center gap-1.5 text-[13px] font-bold text-forest underline underline-offset-4 transition-colors hover:text-forest-dark disabled:cursor-not-allowed disabled:opacity-60'
