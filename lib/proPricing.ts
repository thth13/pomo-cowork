// Display prices in USD. Paddle confirms the final total at checkout.
const monthlyCents = 499
const yearlyCents = 4999
const lifetimeCents = 12999
const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`

export const proPricing = {
  lifetime: usd(lifetimeCents),
  monthly: usd(monthlyCents),
  yearly: usd(yearlyCents),
  yearlyPerMonth: usd(yearlyCents / 12),
  yearlySavingsPercent: Math.round(100 * (1 - yearlyCents / (12 * monthlyCents))),
}

export const holidayStart = Date.parse('2026-12-22T00:00:00Z')
export const holidayEnd = Date.parse('2027-01-08T00:00:00Z')
export const holidayActive = (now = Date.now()) => now >= holidayStart && now < holidayEnd
export const proPlans = ['yearly', 'monthly', 'lifetime'] as const
export type ProPlan = typeof proPlans[number]
export type ProPlanId = `pro-${ProPlan}`

export function planFromId(id: unknown) {
  return proPlans.find(plan => `pro-${plan}` === id)
}

function holidayPrice(regularCents: number, saleCents: number) {
  const discountCents = regularCents - saleCents
  return {
    price: usd(saleCents),
    discountCents,
    percent: Math.round(100 * discountCents / regularCents),
  }
}

export const holidayPrices = {
  lifetime: holidayPrice(lifetimeCents, Math.round(lifetimeCents / 2)),
  yearly: holidayPrice(yearlyCents, 2500),
  monthly: holidayPrice(monthlyCents, 299),
}

export interface HolidayRenewal {
  plan: Exclude<ProPlan, 'lifetime'>
  trial?: boolean
  currency?: string
  nextBilledAt: string
  claimed: boolean
  claimedPercent?: number
}
