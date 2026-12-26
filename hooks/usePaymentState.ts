import { useCallback, useEffect, useState } from 'react'
import type { PaymentState } from '@/lib/paddleSubscription'
import { useAuthStore } from '@/store/useAuthStore'

async function loadPaymentState(signal?: AbortSignal): Promise<PaymentState> {
  const response = await fetch('/api/paddle/payment-method', {
    headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    signal,
  })
  if (!response.ok) throw new Error('Payment state request failed')
  return response.json()
}

/** For an account without Pro access: did its last payment fail, and Paddle's page to fix it. */
export function usePaymentState(userId: string | undefined, enabled: boolean) {
  const [status, setStatus] = useState<PaymentState['status'] | 'checking'>('checking')
  const [opening, setOpening] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    setStatus('checking')
    loadPaymentState(controller.signal)
      .then(state => setStatus(state.status))
      // Checkout repeats this check on the server, so a purchase stays safe.
      .catch(() => { if (!controller.signal.aborted) setStatus('none') })
    return () => controller.abort()
  }, [userId, enabled])

  // Going back from Paddle can restore this page as it was before the payment.
  useEffect(() => {
    const reload = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload() }
    window.addEventListener('pageshow', reload)
    return () => window.removeEventListener('pageshow', reload)
  }, [])

  const updatePaymentMethod = useCallback(async () => {
    setFailed(false)
    setOpening(true)
    try {
      const state = await loadPaymentState()
      if (state.status === 'past_due') {
        if (!state.updateUrl) throw new Error('Payment page is missing')
        window.location.assign(state.updateUrl)
        return
      }
      setStatus(state.status)
      await useAuthStore.getState().checkAuth()
    } catch {
      setFailed(true)
    }
    setOpening(false)
  }, [])

  return { status: enabled ? status : 'none', opening, failed, updatePaymentMethod } as const
}
