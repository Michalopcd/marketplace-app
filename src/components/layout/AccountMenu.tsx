import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../hooks/useAuth'
import { useLogout } from '../../hooks/useLogout'
import { accountName } from '../../utils/accountName'
import { cn } from '../../utils/cn'
import { PATHS } from '../../utils/paths'
import { ACCOUNT_CONTENT as C } from '../account/accountContent'
import { LogoutError } from '../account/LogoutError'
import { ChevronDownIcon, LogoutIcon, UserIcon } from '../icons/icons'

const itemClassName =
  'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold transition-colors duration-200 hover:bg-mint hover:text-forest max-md:min-h-12 max-md:text-base'

/**
 * Account button in the header for a signed-in user (Issue #25, Makiety B). A
 * disclosure, not an ARIA menu: the button shows or hides a plain list with the
 * profile link and logout. Escape closes it and returns focus to the button; so do
 * a click outside and tabbing out (without moving focus).
 *
 * Phones: a round icon and a full-width panel under the sticky bar. md: the icon.
 * lg: icon, name and chevron, as the other header actions show their labels.
 */
export function AccountMenu() {
  const { user } = useAuth()
  const [isOpen, setIsOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const { logOut, isLoggingOut, error, clearError } = useLogout()

  useEffect(() => {
    if (!isOpen) return
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setIsOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsidePress)
    return () => document.removeEventListener('pointerdown', closeOnOutsidePress)
  }, [isOpen])

  if (!user) return null

  const name = accountName(user)
  const label = name ?? C.menu.profileLink

  const toggle = () => {
    if (!isOpen) clearError()
    setIsOpen(!isOpen)
  }

  const closeOnEscape = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || !isOpen) return
    event.stopPropagation()
    setIsOpen(false)
    buttonRef.current?.focus()
  }

  // Tabbing out closes the list. A click on plain text moves focus nowhere
  // (relatedTarget null) and is handled by the outside-press listener instead.
  const closeOnFocusOut = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget
    if (next instanceof Node && !event.currentTarget.contains(next)) setIsOpen(false)
  }

  return (
    <div ref={rootRef} className="relative" onKeyDown={closeOnEscape} onBlur={closeOnFocusOut}>
      <button
        ref={buttonRef}
        type="button"
        // Contains the visible label (WCAG 2.5.3), e.g. "Menu konta: Anna".
        aria-label={`${C.menu.buttonPrefix} ${label}`}
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={toggle}
        className={cn(
          'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors duration-200 hover:bg-mint hover:text-forest lg:pr-3 lg:pl-4',
          isOpen && 'bg-mint text-forest',
        )}
      >
        <span className="grid size-[30px] place-items-center rounded-full bg-forest text-white md:hidden">
          <UserIcon size={18} />
        </span>
        <UserIcon className="max-md:hidden" />
        <span className="max-w-40 truncate max-lg:sr-only">{label}</span>
        <ChevronDownIcon
          size={16}
          className={cn('transition-transform duration-200 max-lg:hidden motion-reduce:transition-none', isOpen && 'rotate-180')}
        />
      </button>

      {isOpen && (
        <div
          id={panelId}
          className="z-50 rounded-xl border border-line bg-white p-2 text-ink shadow-overlay max-md:fixed max-md:inset-x-4 max-md:top-[69px] md:absolute md:top-full md:right-0 md:mt-2 md:w-72"
        >
          <div className="mb-1.5 border-b border-line px-3 pt-2.5 pb-3.5">
            {name && <p className="truncate text-[15px] font-bold">{name}</p>}
            <p className="mt-0.5 text-[13px] text-muted [overflow-wrap:anywhere]">{user.email ?? C.noEmail}</p>
          </div>
          <ul aria-label="Konto" className="grid gap-0.5">
            <li>
              <Link to={PATHS.profile} onClick={() => setIsOpen(false)} className={itemClassName}>
                <UserIcon />
                {C.menu.profileLink}
              </Link>
            </li>
            <li>
              {/* aria-disabled, not disabled: focus stays here, so the list stays open. */}
              <button
                type="button"
                aria-disabled={isLoggingOut || undefined}
                onClick={logOut}
                className={cn(itemClassName, isLoggingOut && 'cursor-progress opacity-70')}
              >
                <LogoutIcon />
                {isLoggingOut ? C.menu.loggingOut : C.menu.logout}
              </button>
            </li>
          </ul>
          {error && <LogoutError message={error} className="mx-1 mt-2 mb-1" />}
        </div>
      )}
    </div>
  )
}
