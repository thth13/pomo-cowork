import type { ProPlan } from '@/lib/proPricing'
import { useAuthStore } from '@/store/useAuthStore'
import { getAnonymousId } from '@/lib/anonymousUser'
import { tracksVisitor, type ClientPaywallEvent } from '@/lib/paywallEventTypes'

export async function logPaywallEvent(
  event: ClientPaywallEvent,
  plan?: ProPlan,
) {
  try {
    let token = useAuthStore.getState().token
    let visitorId: string | null = null
    try {
      token ??= localStorage.getItem('token')
      if (!token && tracksVisitor(event)) visitorId = useAuthStore.getState().guestAccess?.id ?? getAnonymousId()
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
