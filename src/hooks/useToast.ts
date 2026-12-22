import { useContext } from 'react'
import { ToastContext, type ShowToast } from '../components/ui/toastContext'

/** Returns `showToast` from the nearest ToastProvider (RootLayout). */
export function useToast(): ShowToast {
  return useContext(ToastContext)
}
