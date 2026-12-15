import { IconBase, type IconProps } from './IconBase'

/* Navigation icons from the NÓW Figma Make icon set. */

export function MenuIcon(props: IconProps) {
  return (
    <IconBase size={22} {...props}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </IconBase>
  )
}

export function CloseIcon(props: IconProps) {
  return (
    <IconBase size={22} {...props}>
      <path d="m6 6 12 12M18 6 6 18" />
    </IconBase>
  )
}

export function PlusIcon(props: IconProps) {
  return (
    <IconBase size={18} {...props}>
      <path d="M12 5v14M5 12h14" strokeWidth={1.8} />
    </IconBase>
  )
}

export function UserIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="8" r="3.5" strokeWidth={1.6} />
      <path d="M4.8 20c.6-4 3-6 7.2-6s6.6 2 7.2 6" strokeWidth={1.6} />
    </IconBase>
  )
}

export function SearchIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </IconBase>
  )
}

export function FilterIcon(props: IconProps) {
  return (
    <IconBase size={18} {...props}>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </IconBase>
  )
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <IconBase size={18} {...props}>
      <path d="m6 9 6 6 6-6" />
    </IconBase>
  )
}

export function AlertIcon(props: IconProps) {
  return (
    <IconBase size={16} {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 8v4.5M12 16h.01" />
    </IconBase>
  )
}

export function ChevronLeftIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m15 6-6 6 6 6" />
    </IconBase>
  )
}

export function ChevronRightIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m9 6 6 6-6 6" />
    </IconBase>
  )
}

export function ArrowLeftIcon(props: IconProps) {
  return (
    <IconBase size={18} {...props}>
      <path d="M19 12H5m5-5-5 5 5 5" />
    </IconBase>
  )
}

export function CartIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 7h13l-1.5 8H7.5L6 7Zm0 0L5.3 4H3" />
      <circle cx="9" cy="19" r="1.3" />
      <circle cx="16" cy="19" r="1.3" />
    </IconBase>
  )
}

export function ChatIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 5h14v10H9l-4 4z" />
    </IconBase>
  )
}

export function PinIcon(props: IconProps) {
  return (
    <IconBase size={16} {...props}>
      <path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11Z" />
      <circle cx="12" cy="10" r="2" />
    </IconBase>
  )
}

export function ArrowIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 12h14m-5-5 5 5-5 5" />
    </IconBase>
  )
}

/* Auth forms (Issue #24). */

export function EyeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.8" />
    </IconBase>
  )
}

export function EyeOffIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9.9 5.7A9.9 9.9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4M6.3 7.3C3.9 8.9 2.5 12 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.3-1.1" />
      <path d="M9.9 10a2.8 2.8 0 0 0 4 4M4 4l16 16" />
    </IconBase>
  )
}

export function CheckIcon(props: IconProps) {
  return (
    <IconBase size={16} {...props}>
      <path d="m5 12.5 4.2 4.2L19 7" />
    </IconBase>
  )
}

/* Account menu (Issue #25). */

export function LogoutIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M14 8l4 4-4 4M18 12H9" strokeWidth={1.6} />
    </IconBase>
  )
}

/* Owner actions (Issue #40, Makiety C). */

export function PencilIcon(props: IconProps) {
  return (
    <IconBase size={18} {...props}>
      <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
    </IconBase>
  )
}

export function TagIcon(props: IconProps) {
  return (
    <IconBase size={18} {...props}>
      <path d="M3 12V4h8l10 10-8 8L3 12Z" />
      <circle cx="7.5" cy="8.5" r="1.2" />
    </IconBase>
  )
}

export function UndoIcon(props: IconProps) {
  return (
    <IconBase size={18} {...props}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
    </IconBase>
  )
}

export function TrashIcon(props: IconProps) {
  return (
    <IconBase size={18} {...props}>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" strokeWidth={1.6} />
    </IconBase>
  )
}
