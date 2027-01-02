'use client'

import { premiumHeaders } from '@/lib/premiumIdentity'
import useSWR, { useSWRConfig } from 'swr'
import { useCallback, useEffect } from 'react'
import { useAuthStore } from '@/store/useAuthStore'
import type { DashboardStatisticsData } from '@/lib/statistics'
import type { CustomOverviewData, OverviewRange } from '@/lib/focusOverview'
import { hasActiveProAccess } from '@/lib/proAccess'

export function useStatisticsIdentity() {
  return useAuthStore(state => state.token ?? (hasActiveProAccess(state.guestAccess) ? state.guestAccess?.id : null))
}

export class StatisticsError extends Error {
  constructor(public status: number) { super('Unable to load statistics') }
}

async function fetchStatistics<T>(url: string, auth: string, timezone: string, range?: OverviewRange): Promise<T> {
  const params = new URLSearchParams({ timezone, ...range })
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20_000)
  try {
    const response = await fetch(`${url}?${params}`, { headers: premiumHeaders(auth), signal: controller.signal, cache: 'no-store' })
    if (!response.ok) throw new StatisticsError(response.status)
    return await response.json()
  } finally { clearTimeout(timeout) }
}

const options = { keepPreviousData: false, revalidateOnFocus: true, refreshInterval: 60_000, shouldRetryOnError: false }

export function useCustomOverview(range: OverviewRange | null, timezone: string) {
  const token = useStatisticsIdentity()
  const key = range && token ? ['/api/statistics', token, timezone, 'range', range.from, range.to] as const : null
  return useSWR<CustomOverviewData, StatisticsError>(key,
    ([url, auth, zone, , from, to]: NonNullable<typeof key>) => fetchStatistics<CustomOverviewData>(url, auth, zone, { from, to }), options)
}

export function useStatistics() {
  const token = useStatisticsIdentity()
  const { user, isLoading: authLoading } = useAuthStore()
  const { mutate: mutateCache } = useSWRConfig()
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const key = !authLoading && token ? ['/api/statistics', token, timezone, user?.id, hasActiveProAccess(user)] as const : null
  const { data, error, isLoading, isValidating, mutate } = useSWR<DashboardStatisticsData, StatisticsError>(key,
    ([url, auth, zone]: NonNullable<typeof key>) => fetchStatistics<DashboardStatisticsData>(url, auth, zone), options)
  const refresh = useCallback(() => {
    void mutate()
    if (token) void mutateCache(key => Array.isArray(key) && key[1] === token && (key[0] === '/api/statistics/report' || key[0] === '/api/statistics/entries' || (key[0] === '/api/statistics' && key[3] === 'range')))
  }, [mutate, mutateCache, token])
  useEffect(() => {
    window.addEventListener('session-completed', refresh)
    return () => window.removeEventListener('session-completed', refresh)
  }, [refresh])
  return { data: key ? data : undefined, error: key ? error : undefined, loading: authLoading || Boolean(key && isLoading), refreshing: isValidating, signedIn: Boolean(token), retry: refresh }
}
