import type { ReactNode } from 'react'
import { CheckIcon } from '../icons/icons'

interface AuthLayoutProps {
  eyebrow: string
  title: string
  /** A short text or a list of points under the brand panel's title. */
  text?: string
  points?: readonly string[]
  children: ReactNode
}

/**
 * Two-column frame of the auth pages (Makiety A): the form on cream and, from `lg`,
 * a dark brand panel on the left. The panel comes after the form in the DOM, so
 * screen readers and keyboard users reach the form first; on mobile it is hidden.
 *
 * Below `lg` the form fills the content width (same gutters as Container); the
 * 440px column applies only next to the panel. The panel is forest-dark, not the
 * footer's pine, and ends with a hairline so the two dark areas never merge.
 */
export function AuthLayout({ eyebrow, title, text, points, children }: AuthLayoutProps) {
  return (
    <div className="grid lg:min-h-[760px] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* Below lg the form block is centred vertically in the section; a taller block
          (REGISTER, errors, larger text) simply makes the section taller. */}
      <div className="flex justify-center bg-cream px-4 py-10 max-lg:items-center md:px-8 md:py-14 lg:px-16 lg:pt-22 lg:pb-24">
        <div className="w-full lg:max-w-[440px]">{children}</div>
      </div>

      <div className="relative hidden flex-col justify-end gap-[18px] overflow-hidden border-b border-white/10 bg-forest-dark p-16 text-cream lg:order-first lg:flex">
        <span aria-hidden="true" className="absolute -top-[90px] -right-[90px] size-80 rounded-full bg-forest" />
        <span aria-hidden="true" className="absolute top-[120px] right-[70px] size-16 rounded-full bg-sun" />
        <p className="relative text-[11px] font-bold tracking-[0.14em] text-mist uppercase">{eyebrow}</p>
        <p className="relative max-w-[12ch] font-display text-[56px] leading-[1.02] tracking-[-0.02em]">
          {title}
        </p>
        {text && <p className="relative max-w-[38ch] text-[15px] leading-relaxed text-sage">{text}</p>}
        {points && (
          <ul className="relative grid gap-3 text-[15px] text-sage">
            {points.map((point) => (
              <li key={point} className="flex items-start gap-2.5">
                <CheckIcon className="mt-[3px] shrink-0 text-sun" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
