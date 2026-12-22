import { createContext } from 'react'

export type ToastVariant = 'success' | 'error' | 'info'

export interface ToastOptions {
  message: string
  /** Defaults to `success`. Errors stay until closed; the others close on their own. */
  variant?: ToastVariant
}

export type ShowToast = (options: ToastOptions) => void

/**
 * Shows a short notice after a user action (Issue #76). Without a ToastProvider
 * (components rendered on their own, e.g. in tests) toasts are silently dropped.
 */
export const ToastContext = createContext<ShowToast>(() => {})
