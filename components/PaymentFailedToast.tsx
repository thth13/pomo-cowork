'use client'

import { useCallback, useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { CreditCard } from 'lucide-react'
import NotificationToast from '@/components/NotificationToast'
import { useI18n } from '@/components/I18nProvider'
import { usePaymentState } from '@/hooks/usePaymentState'
import { useAuthStore } from '@/store/useAuthStore'

const DAY = 86_400_000
const dismissedAt = new Map<string, number>()

function dismissedRecently(key: string) {
  let saved = dismissedAt.get(key) ?? 0
  try { saved = Math.max(saved, Number(localStorage.getItem(key)) || 0) } catch { /* Use memory when storage is unavailable. */ }
  return Date.now() - saved < DAY
}

/** Stays until closed and comes back a day later while the payment is still overdue. */
export default function PaymentFailedToast() {
  const userId = useAuthStore(state => state.user?.id)
  const pathname = usePathname()
  const { t: { billing: copy } } = useI18n()
  const { status, opening, failed, updatePaymentMethod } = usePaymentState()
  const [visibleFor, setVisibleFor] = useState<string | null>(null)
  const key = `pomo:payment-failed:${userId}`
  // These pages already explain the failed payment themselves.
  const enabled = status === 'past_due' && pathname !== '/settings' && pathname !== '/purchase'
  const visible = enabled && visibleFor === key

  useEffect(() => {
    if (!enabled || visible) return
    const check = () => {
      if (document.hidden || dismissedRecently(key)) return
      // Share the existing corner with the other toasts and wait for dialogs.
      if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]:not([hidden]), .rank-toast')) return
      setVisibleFor(key)
    }
    check()
    const interval = window.setInterval(check, 1000)
    return () => window.clearInterval(interval)
  }, [enabled, visible, key])

  const dismiss = useCallback(() => {
    dismissedAt.set(key, Date.now())
    try { localStorage.setItem(key, String(Date.now())) } catch { /* Memory still hides it on this page. */ }
    setVisibleFor(null)
  }, [key])

  return <NotificationToast variant="product-update" type="error" isVisible={visible} onClose={dismiss} duration={0}
    notificationKey={key} title={copy.failed} message={copy.failedTitle}
    description={failed ? copy.openError : copy.failedHelp}
    icon={<CreditCard size={26} aria-hidden="true" />} accent="var(--pixel-tomato-ink)"
    action={<button type="button" className="wrapped-toast-action" disabled={opening}
      onClick={() => { void updatePaymentMethod() }}>{opening ? copy.opening : `${copy.update} →`}</button>} />
}
