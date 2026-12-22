'use client'

import useSWR from 'swr'
import type { HolidayRenewal } from '@/lib/proPricing'

const endpoint = '/api/paddle/holiday-renewal'

export function useHolidayRenewal(token: string | null, subscription?: string | null) {
  const { data, mutate } = useSWR<HolidayRenewal | null>(
    token && subscription ? [endpoint, subscription, token] : null,
    async () => {
      const response = await fetch(endpoint, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
      if (!response.ok) throw new Error('Could not check renewal')
      return (await response.json()).offer
    },
    { dedupingInterval: 60_000, errorRetryCount: 2 }
  )
  async function claim(targetPlan: HolidayRenewal['plan']): Promise<'changed' | undefined> {
    if (!token || !data || data.claimed) return
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan: data.plan, targetPlan, trial: Boolean(data.trial), nextBilledAt: data.nextBilledAt, pagePath: window.location.pathname }),
    })
    if (response.status === 409) return 'changed'
    if (!response.ok) throw new Error('Could not confirm discount')
    const { offer } = await response.json()
    if (!offer?.claimed) throw new Error('Missing discount')
    await mutate(offer, false)
    if (offer.plan !== targetPlan) return 'changed'
  }
  return { offer: data ?? null, claim, refresh: () => void mutate() }
}
