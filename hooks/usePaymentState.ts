import { useCallback, useState } from 'react'
import useSWR from 'swr'
import { hasActiveProAccess } from '@/lib/proAccess'
import type { PaymentState } from '@/lib/paddleSubscription'
import { useAuthStore } from '@/store/useAuthStore'

async function loadPaymentState(): Promise<PaymentState> {
  const response = await fetch('/api/paddle/payment-method', {
    headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    cache: 'no-store',
  })
  if (!response.ok) throw new Error('Payment state request failed')
  return response.json()
}

/**
 * For an account that lost Pro but still has a subscription: did its last payment fail?
 * All callers share one request. Everyone else gets 'none' without asking the server.
 */
export function usePaymentState() {
  const user = useAuthStore(state => state.user)
  const [opening, setOpening] = useState(false)
  const [failed, setFailed] = useState(false)
  const needsCheck = Boolean(user?.paddleSubscriptionId) && !user?.isAnonymous && !hasActiveProAccess(user)
  const { data, error, mutate } = useSWR<PaymentState>(
    needsCheck ? ['/api/paddle/payment-method', user?.id] : null,
    loadPaymentState,
    {
      dedupingInterval: 10_000,
      focusThrottleInterval: 30_000,
      // Paid, but the webhook has not restored Pro yet.
      refreshInterval: latest => latest?.status === 'active' ? 30_000 : 0,
      onSuccess: state => { if (state.status === 'active') void useAuthStore.getState().checkAuth() },
    },
  )
  // Checkout repeats this check on the server, so a failed request here stays safe.
  const status = !needsCheck ? 'none' : data?.status ?? (error ? 'none' : 'checking')

  const updatePaymentMethod = useCallback(async () => {
    setFailed(false)
    setOpening(true)
    try {
      // The link carries a temporary token, so always ask for a new one.
      const state = await loadPaymentState()
      if (state.status === 'past_due') {
        if (!state.updateUrl) throw new Error('Payment page is missing')
        // Going back from Paddle can restore this page as it was before the payment.
        window.addEventListener('pageshow', () => window.location.reload(), { once: true })
        window.location.assign(state.updateUrl)
        return
      }
      await mutate(state, { revalidate: false })
      await useAuthStore.getState().checkAuth()
    } catch {
      setFailed(true)
    }
    setOpening(false)
  }, [mutate])

  return { status, opening, failed, updatePaymentMethod } as const
}
