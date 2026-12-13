import { useAuthStore } from '@/store/useAuthStore'
import { getAnonymousId } from '@/lib/anonymousUser'
import { GET_PRO_CLICK, type PaywallEventName } from '@/lib/paywallEventTypes'

export async function logPaywallEvent(
  event: PaywallEventName,
  plan?: 'monthly' | 'yearly',
) {
  try {
    let token = useAuthStore.getState().token
    let visitorId: string | null = null
    try {
      token ??= localStorage.getItem('token')
      if (!token && event === GET_PRO_CLICK) visitorId = getAnonymousId()
    } catch {
      // Keep counting clicks when browser storage is unavailable.
    }
    const response = await fetch('/api/paywall/events', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ event, plan, pagePath: window.location.pathname, visitorId: visitorId ?? undefined }),
      keepalive: true,
    })
    if (!response.ok) console.error('Could not save paywall event:', response.status)
  } catch (error) {
    // Analytics failures must not interrupt opening a modal or checking out.
    console.error('Could not save paywall event:', error)
  }
}
