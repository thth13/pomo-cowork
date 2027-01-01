import useSWR from 'swr'
import type { PlanUpgrade, YearlyQuote } from '@/lib/paddleUpgrade'
import { hasActiveProAccess, hasLifetimeAccess } from '@/lib/proAccess'
import { useAuthStore } from '@/store/useAuthStore'

const endpoint = '/api/paddle/upgrade'
const authorization = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` })

async function loadPlan(): Promise<PlanUpgrade> {
  const response = await fetch(endpoint, { headers: authorization(), cache: 'no-store' })
  if (!response.ok) throw new Error('Could not check the plan')
  return response.json()
}

/** The current plan of a Pro member and the price of switching to yearly. Asks nothing for everyone else. */
export function usePlanUpgrade(enabled = true) {
  const user = useAuthStore(state => state.user)
  const eligible = hasActiveProAccess(user) && !hasLifetimeAccess(user) && !user?.isAnonymous
  const { data, error, isValidating, mutate } = useSWR<PlanUpgrade>(
    enabled && eligible ? [endpoint, user?.id, user?.paddleSubscriptionId, user?.proExpiresAt, user?.paddleCancelAt] : null,
    loadPlan,
    { dedupingInterval: 10_000, revalidateOnFocus: false, errorRetryCount: 2 },
  )

  async function switchToYearly(quote: YearlyQuote): Promise<'done' | 'changed' | 'declined'> {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { ...authorization(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ due: quote.due, currency: quote.currency, trial: quote.trial }),
    })
    if (response.status === 402) return 'declined'
    if (response.status === 409) {
      await mutate()
      return 'changed'
    }
    if (!response.ok) {
      // The change may have gone through before the connection failed, so show the real plan.
      void mutate()
      throw new Error('Could not switch the plan')
    }
    await useAuthStore.getState().checkAuth()
    return 'done'
  }

  return { eligible, data, failed: Boolean(error) && !isValidating, retry: () => void mutate(), switchToYearly }
}
