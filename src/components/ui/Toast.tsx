import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '../../utils/cn'
import { AlertIcon, CheckIcon, CloseIcon } from '../icons/icons'
import { TOAST_CONTENT, TOAST_DURATION_MS } from './toastContent'
import { ToastContext, type ToastOptions, type ToastVariant } from './toastContext'

interface ToastItemData {
  id: number
  message: string
  variant: ToastVariant
}

interface ToastItemProps {
  toast: ToastItemData
  onDismiss: (id: number) => void
}

function ToastItem({ toast, onDismiss }: ToastItemProps) {
  const [isHovered, setIsHovered] = useState(false)
  const [hasFocus, setHasFocus] = useState(false)
  const remainingMs = useRef(TOAST_DURATION_MS)
  const isError = toast.variant === 'error'
  const isPaused = isHovered || hasFocus

  // Errors stay until closed; others close after TOAST_DURATION_MS of running
  // time. A pause (hover or focus inside) keeps the time left for the resume.
  useEffect(() => {
    if (isError || isPaused) return
    const startedAt = Date.now()
    const timer = setTimeout(() => onDismiss(toast.id), remainingMs.current)
    return () => {
      clearTimeout(timer)
      remainingMs.current -= Date.now() - startedAt
    }
  }, [isError, isPaused, onDismiss, toast.id])

  // Closing removes the focused button, so focus goes to the next toast, else to
  // <main> (RootLayout's skip-link target), instead of falling back to <body>.
  function close(item: HTMLElement) {
    if (item.contains(document.activeElement)) {
      const toasts = [...document.querySelectorAll<HTMLElement>('[data-toast]')]
      const index = toasts.indexOf(item)
      const next = toasts[index + 1] ?? toasts[index - 1]
      const target = next?.querySelector<HTMLElement>('button') ?? document.getElementById('main-content')
      target?.focus()
    }
    onDismiss(toast.id)
  }

  return (
    <div
      data-toast
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setHasFocus(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHasFocus(false)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') close(event.currentTarget)
      }}
      className={cn(
        'pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-white py-2 pr-1.5 pl-4 text-sm shadow-overlay',
        isError ? 'border-danger' : 'border-line',
      )}
    >
      {isError ? (
        <AlertIcon size={18} className="mt-2.5 shrink-0 text-danger" />
      ) : (
        <CheckIcon size={18} className="mt-2.5 shrink-0 text-forest" />
      )}
      <p className="min-w-0 flex-1 py-2 font-semibold [overflow-wrap:anywhere]">{toast.message}</p>
      <button
        type="button"
        onClick={(event) => {
          const item = event.currentTarget.closest<HTMLElement>('[data-toast]')
          if (item) close(item)
        }}
        aria-label={TOAST_CONTENT.close}
        className="grid size-11 shrink-0 place-items-center rounded-md text-muted hover:text-ink"
      >
        <CloseIcon size={18} />
      </button>
    </div>
  )
}

/**
 * Toasts for the results of user actions (Issue #76). Both live regions are on
 * the page from the start, so screen readers announce toasts added to them;
 * focus stays where it is. Form errors stay next to their fields and errors
 * that stop a page from showing have their own view (ErrorMessage, RouteError).
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItemData[]>([])
  const nextId = useRef(0)

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const showToast = useCallback(({ message, variant = 'success' }: ToastOptions) => {
    nextId.current += 1
    const id = nextId.current
    setToasts((current) => [...current, { id, message, variant }])
  }, [])

  const errors = toasts.filter((toast) => toast.variant === 'error')
  const notices = toasts.filter((toast) => toast.variant !== 'error')

  return (
    <ToastContext value={showToast}>
      {children}
      <div className="pointer-events-none fixed inset-x-3 bottom-3 z-50 flex flex-col gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-96">
        {/* Live regions without a role: an empty alert/status role on every page
            would be noise for assistive technology. */}
        <div aria-live="assertive" className="flex flex-col gap-2">
          {errors.map((toast) => (
            <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
          ))}
        </div>
        <div aria-live="polite" className="flex flex-col gap-2">
          {notices.map((toast) => (
            <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
          ))}
        </div>
      </div>
    </ToastContext>
  )
}
