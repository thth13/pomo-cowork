// Display prices in USD. Paddle confirms the final total at checkout.
const monthlyCents = 499
const yearlyCents = 4999
const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`

export const proPricing = {
  monthly: usd(monthlyCents),
  yearly: usd(yearlyCents),
  yearlyPerMonth: usd(yearlyCents / 12),
  yearlySavingsPercent: Math.round(100 * (1 - yearlyCents / (12 * monthlyCents))),
}
