import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { useAuth } from "../../hooks/useAuth";
import { useLogout } from "../../hooks/useLogout";
import { accountName } from "../../utils/accountName";
import { cn } from "../../utils/cn";
import { ACCOUNT_CONTENT } from "../account/accountContent";
import { LogoutError } from "../account/LogoutError";
import { CloseIcon, LogoutIcon, MenuIcon, PlusIcon } from "../icons/icons";
import { ButtonLink } from "../ui/ButtonLink";
import { Logo } from "./Logo";
import { NavItemLink } from "./NavItemLink";
import {
  FAVORITES_LINK,
  HOME_LINK,
  LOGIN_LINK,
  PROFILE_LINK,
  SELL_LINK,
  SHOP_LINKS,
} from "./navigationLinks";

const DESKTOP_QUERY = "(min-width: 48rem)";

const DRAWER_LINKS = [HOME_LINK, ...SHOP_LINKS, FAVORITES_LINK];

const drawerItemClassName = (isActive: boolean) =>
  cn(
    "flex min-h-12 w-full items-center gap-2.5 border-b px-3 py-3 text-left text-base font-medium transition-colors duration-200",
    isActive
      ? "border-forest bg-mint text-forest"
      : "border-forest/30 text-ink hover:border-forest hover:bg-mint hover:text-forest",
  );

const iconButtonClassName =
  "group grid size-11 place-items-center rounded-lg text-ink transition-all duration-200 hover:bg-mint hover:text-forest active:bg-mint active:scale-90 motion-reduce:transition-none";

export function MobileMenu() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const menuId = useId();
  const accountTitleId = useId();
  const { status, user } = useAuth();

  const close = () => {
    dialogRef.current?.close();
  };

  // Logout goes home (Issue #25); the drawer closes once it succeeds, and stays
  // open with the reason when it fails.
  const { logOut, isLoggingOut, error, clearError } = useLogout({ onLoggedOut: close });

  const open = () => {
    clearError();
    dialogRef.current?.showModal();
    setIsOpen(true);
  };

  // Close the menu when switching to desktop layout.
  useEffect(() => {
    if (!isOpen) return;

    const query = window.matchMedia(DESKTOP_QUERY);

    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) {
        close();
      }
    };

    query.addEventListener("change", closeOnDesktop);

    return () => {
      query.removeEventListener("change", closeOnDesktop);
    };
  }, [isOpen]);

  // Close on backdrop click or navigation.
  const handleClick = (event: MouseEvent<HTMLDialogElement>) => {
    const { target, currentTarget } = event;

    const isLink = target instanceof Element && target.closest("a") !== null;

    if (target === currentTarget || isLink) {
      close();
    }
  };

  return (
    <>
      {/* Hamburger button */}
      <button
        type="button"
        onClick={open}
        aria-label="Otwórz menu"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={menuId}
        className={`${iconButtonClassName} -ml-[10px] md:hidden`}
      >
        <MenuIcon
          size={24}
          className="transition-transform duration-200 group-hover:scale-110 motion-reduce:transition-none"
        />
      </button>

      {/* Mobile navigation drawer */}
      <dialog
        ref={dialogRef}
        id={menuId}
        aria-label="Menu"
        onClose={() => setIsOpen(false)}
        onClick={handleClick}
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[min(85vw,340px)] max-w-none -translate-x-full bg-white p-0 text-ink transition-[translate,overlay,display] transition-discrete duration-300 backdrop:bg-ink/35 backdrop:backdrop-blur-[2px] open:translate-x-0 starting:open:-translate-x-full md:hidden"
      >
        <div className="flex h-full flex-col overflow-y-auto p-6">
          {/* Logo and close button */}
          <div className="flex items-center justify-between border-b border-line pb-5">
            <Logo />

            <button
              type="button"
              onClick={close}
              aria-label="Zamknij menu"
              className={iconButtonClassName}
            >
              <CloseIcon
                size={24}
                className="transition-transform duration-200 group-hover:rotate-90 group-active:rotate-90 motion-reduce:transition-none"
              />
            </button>
          </div>

          {/* Navigation links */}
          <nav aria-label="Menu mobilne" className="pt-5">
            <ul className="space-y-1">
              {DRAWER_LINKS.map((item) => (
                <li key={item.to}>
                  <NavItemLink item={item} className={drawerItemClassName} />
                </li>
              ))}
              {/* Hidden while the session is restored, like the header's login. */}
              {status === "unauthenticated" && (
                <li>
                  <NavItemLink item={LOGIN_LINK} className={drawerItemClassName} />
                </li>
              )}
            </ul>
          </nav>

          {/* Signed-in user: the account in place of "Zaloguj się" (Issue #25, Makiety B). */}
          {status === "authenticated" && user && (
            <section aria-labelledby={accountTitleId} className="mt-5">
              <h2
                id={accountTitleId}
                className="flex items-center gap-2.5 text-[11px] font-bold tracking-[0.15em] text-moss uppercase"
              >
                <span aria-hidden="true" className="h-px w-[25px] bg-current opacity-80" />
                {ACCOUNT_CONTENT.drawerTitle}
              </h2>
              <div className="mt-2.5 rounded-lg bg-cream p-3">
                {accountName(user) && (
                  <p className="truncate text-[15px] font-bold">{accountName(user)}</p>
                )}
                <p className="mt-0.5 text-[13px] text-muted [overflow-wrap:anywhere]">
                  {user.email ?? ACCOUNT_CONTENT.noEmail}
                </p>
              </div>
              <ul className="mt-1.5 space-y-1">
                <li>
                  <NavItemLink item={PROFILE_LINK} className={drawerItemClassName} />
                </li>
                <li>
                  {/* aria-disabled keeps focus on the button while signing out. */}
                  <button
                    type="button"
                    aria-disabled={isLoggingOut || undefined}
                    onClick={logOut}
                    className={cn(drawerItemClassName(false), isLoggingOut && "cursor-progress opacity-70")}
                  >
                    <LogoutIcon />
                    {isLoggingOut ? ACCOUNT_CONTENT.menu.loggingOut : ACCOUNT_CONTENT.menu.logout}
                  </button>
                </li>
              </ul>
              {error && <LogoutError message={error} className="mt-3" />}
            </section>
          )}

          {/* Sell button */}
          <ButtonLink to={SELL_LINK.to} fullWidth className="mt-7">
            <PlusIcon />
            {SELL_LINK.label}
          </ButtonLink>
        </div>
      </dialog>
    </>
  );
}
