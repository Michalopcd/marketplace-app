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
import { Avatar } from '../profile/Avatar'

const itemClassName =
  'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold transition-colors duration-200 hover:bg-mint hover:text-forest max-md:min-h-12 max-md:text-base'

/**
 * Account button in the header for a signed-in user (Issue #25, Makiety B). A
 * disclosure, not an ARIA menu: the button shows or hides a plain list with the
 * profile link and logout. Escape closes it and returns focus to the button; so do
 * a click outside and tabbing out (without moving focus).
 *
 * Phones (Issue #57): only the 36×36 profile photo, a plain link to the profile
 * (logout is in the drawer menu). md: the photo opens the list. lg: photo, name
 * and chevron, as the other header actions show their labels.
 */
export function AccountMenu() {
  const { user, avatarUrl } = useAuth()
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
    <>
      <Link
        to={PATHS.profile}
        aria-label={name ? `${C.menu.photoLinkPrefix} ${name}` : C.menu.photoLinkNoName}
        className="inline-grid min-h-11 min-w-11 place-items-center rounded-full md:hidden"
      >
        <Avatar name={label} url={avatarUrl} className="size-9 text-[36px]" />
      </Link>
      <div ref={rootRef} className="relative max-md:hidden" onKeyDown={closeOnEscape} onBlur={closeOnFocusOut}>
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={toggle}
          className={cn(
            'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors duration-200 hover:bg-mint hover:text-forest lg:pr-3 lg:pl-4',
            isOpen && 'bg-mint text-forest',
          )}
        >
          <Avatar name={label} url={avatarUrl} className="size-[30px] text-[30px]" />
          {/* The name comes from the text, so it always contains the visible label
              (WCAG 2.5.3, Issue #78), e.g. "Menu konta: Anna". */}
          <span className="max-w-40 truncate max-lg:sr-only">
            <span className="sr-only">{C.menu.buttonPrefix}</span> {label}
          </span>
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
    </>
  )
}
