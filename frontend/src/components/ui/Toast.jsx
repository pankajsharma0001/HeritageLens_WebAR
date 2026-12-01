/**
 * Toast — reusable notification banner + context hook
 * -----------------------------------------------------
 * Usage:
 *   1. Wrap <App /> in <ToastProvider>
 *   2. Inside any component:
 *        const { showToast } = useToast()
 *        showToast('Link copied to clipboard!', 'success')
 */

import { createContext, useCallback, useContext, useState } from 'react'
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react'

const ToastContext = createContext(null)

const TYPE_STYLES = {
  success: {
    wrapper: 'bg-[#1a0f0a] text-cream border-brand/30',
    icon: CheckCircle2,
    iconColor: 'text-emerald-400',
  },
  error: {
    wrapper: 'bg-[#2a1210] text-cream border-red-400/40',
    icon: AlertCircle,
    iconColor: 'text-red-400',
  },
  info: {
    wrapper: 'bg-[#1a0f0a] text-cream border-brand/30',
    icon: Info,
    iconColor: 'text-brand-light',
  },
}

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null)

  const dismiss = useCallback(() => setToast(null), [])

  const showToast = useCallback((message, type = 'success', durationMs = 3200) => {
    const id = Date.now()
    setToast({ id, message, type })
    window.setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current))
    }, durationMs)
  }, [])

  const style = toast ? (TYPE_STYLES[toast.type] ?? TYPE_STYLES.info) : null
  const Icon = style?.icon

  return (
    <ToastContext.Provider value={{ showToast, dismiss }}>
      {children}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[100] px-4 w-full max-w-md pointer-events-none"
        >
          <div
            className={
              'pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl ' +
              'border shadow-[0_12px_32px_rgba(0,0,0,0.28)] backdrop-blur-md ' +
              style.wrapper
            }
          >
            {Icon && <Icon size={18} className={`shrink-0 ${style.iconColor}`} aria-hidden="true" />}
            <p className="text-sm font-medium flex-1 leading-snug">{toast.message}</p>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss notification"
              className="p-1 text-cream/60 hover:text-cream transition-colors cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    throw new Error('useToast must be used inside a <ToastProvider>')
  }
  return ctx
}
