'use client'

import { useEffect, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react'
import { useI18n } from '@/components/I18nProvider'

interface NotificationToastProps {
  message: string
  isVisible: boolean
  onClose: () => void
  type?: 'info' | 'warning' | 'error' | 'success'
  duration?: number
  variant?: 'default' | 'rank-up' | 'monthly-wrapped' | 'product-update'
  notificationKey?: string
  title?: string
  description?: string
  icon?: ReactNode
  accent?: string
  action?: ReactNode
}

export default function NotificationToast({ 
  message, 
  isVisible, 
  onClose, 
  type = 'warning',
  duration = 3000,
  variant = 'default',
  notificationKey,
  title,
  description,
  icon,
  accent,
  action,
}: NotificationToastProps) {
  const { t } = useI18n()
  const reducedMotion = useReducedMotion()
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [hidden, setHidden] = useState(false)
  const paused = hovered || focused || hidden

  useEffect(() => {
    if (!isVisible) {
      setHovered(false)
      setFocused(false)
    }
  }, [isVisible])

  useEffect(() => {
    const update = () => setHidden(document.hidden)
    update()
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])

  useEffect(() => {
    if (isVisible && duration > 0 && !paused) {
      const timer = setTimeout(() => {
        onClose()
      }, duration)

      return () => clearTimeout(timer)
    }
  }, [isVisible, duration, onClose, paused, notificationKey])

  const pauseHandlers = {
    onMouseEnter: () => setHovered(true),
    onMouseLeave: () => setHovered(false),
    onFocus: () => setFocused(true),
    onBlur: (event: FocusEvent<HTMLDivElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
    },
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    },
  }

  if (variant === 'rank-up' || variant === 'monthly-wrapped' || variant === 'product-update') {
    return (
      <div className="notification-corner" data-i18n-ignore>
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {isVisible ? `${title} ${message}. ${description}` : ''}
        </div>
        <AnimatePresence mode="wait">
          {isVisible && (
            <motion.div
              key={notificationKey}
              className="rank-toast"
              style={{ '--rank-accent': accent } as CSSProperties}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -16, scale: 0.98 }}
              transition={reducedMotion ? { duration: 0.15 } : { duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              {...pauseHandlers}
            >
              <div className="rank-toast-emblem" aria-hidden="true">{icon}</div>
              <div className="rank-toast-copy">
                <p className="rank-toast-eyebrow">{title}</p>
                <p className="rank-toast-name">{message}</p>
                <p className="rank-toast-description">{description}</p>
                {action && <div className={variant === 'rank-up' ? 'mt-2 text-xs underline underline-offset-4' : 'mt-3 text-xs'}>{action}</div>}
              </div>
              <button type="button" className="rank-toast-close" onClick={onClose} aria-label={t.common.close}>
                <X size={16} aria-hidden="true" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    )
  }

  const Icon = { error: AlertCircle, success: CheckCircle2, info: Info, warning: AlertTriangle }[type]

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={{ opacity: 0, y: reducedMotion ? 0 : 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: reducedMotion ? 0 : 10 }}
          transition={{ duration: reducedMotion ? 0.12 : 0.26, ease: "easeOut" }}
          className="fixed inset-x-0 bottom-6 z-50 flex justify-center px-4"
          {...pauseHandlers}
        >
          <div className="status-toast" data-type={type}>
            <Icon size={20} aria-hidden />
            <span role="status">{message}</span>
            <button
              onClick={onClose}
              type="button"
              aria-label={t.common.close}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
