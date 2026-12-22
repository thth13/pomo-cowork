export const GET_PRO_CLICK = 'navbar_get_pro_click'
export const HOLIDAY_CLAIMED = 'holiday_renewal_claimed'
export const PRO_PURCHASE = 'pro_purchase'
export const HOLIDAY_PURCHASE = 'holiday_purchase'
export const holidayMetrics = ['holiday_modal_open', 'holiday_navbar_click', HOLIDAY_PURCHASE, HOLIDAY_CLAIMED] as const
export type HolidayStats = Record<typeof holidayMetrics[number], number>

export const holidayEvents = [
  'holiday_navbar_click',
  'holiday_modal_open',
  'holiday_plan_click',
  HOLIDAY_PURCHASE,
  'holiday_claim_click',
  HOLIDAY_CLAIMED,
  'holiday_modal_close',
] as const

const paywallEvents = [GET_PRO_CLICK, 'paywall_open', 'paywall_checkout_click', PRO_PURCHASE, 'support_pomo_click', ...holidayEvents] as const
export type PaywallEventName = typeof paywallEvents[number]
export type ClientPaywallEvent = Exclude<PaywallEventName, typeof HOLIDAY_CLAIMED | typeof HOLIDAY_PURCHASE | typeof PRO_PURCHASE>

export function isPaywallEvent(value: unknown): value is PaywallEventName {
  return paywallEvents.some(event => event === value)
}

export function tracksVisitor(event: PaywallEventName) {
  return event === GET_PRO_CLICK || holidayEvents.some(name => name === event)
}
