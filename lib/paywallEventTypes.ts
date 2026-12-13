export const GET_PRO_CLICK = 'navbar_get_pro_click'

const paywallEvents = [GET_PRO_CLICK, 'paywall_open', 'paywall_checkout_click', 'support_pomo_click'] as const
export type PaywallEventName = typeof paywallEvents[number]

export function isPaywallEvent(value: unknown): value is PaywallEventName {
  return paywallEvents.some(event => event === value)
}
