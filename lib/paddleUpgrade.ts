import { findOwnSubscription, paddleRequest, type PaddleSubscription } from '@/lib/paddleSubscription'

export interface YearlyQuote {
  currency: string
  /** All amounts are in the currency's smallest unit and include tax. */
  price: number
  credit: number
  /** Charged now, or when the free trial ends. */
  due: number
  renewal: number
  trial: boolean
  nextBilledAt: string
}

export interface PlanUpgrade {
  plan: 'monthly' | 'yearly' | null
  canceling: boolean
  /** Null when this subscription cannot switch to yearly now. */
  quote: YearlyQuote | null
}

interface Totals { total: string; grand_total: string }
interface Preview extends PaddleSubscription {
  currency_code: string
  immediate_transaction: { details: { totals: Totals } } | null
  next_transaction: { details: { totals: Totals } } | null
  recurring_transaction_details: { totals: Totals }
}

// Paddle locks subscription changes shortly before renewal.
const LOCK_MS = 30 * 60_000

function planOf(subscription: PaddleSubscription) {
  const priceId = subscription.items?.[0]?.price.id
  if (!priceId) return null
  return priceId === process.env.PADDLE_PRICE_ID_PRO_YEARLY ? 'yearly'
    : priceId === process.env.PADDLE_PRICE_ID_PRO_MONTHLY ? 'monthly' : null
}

function yearlyChange(trial: boolean) {
  return JSON.stringify({
    items: [{ price_id: process.env.PADDLE_PRICE_ID_PRO_YEARLY, quantity: 1 }],
    // A trial keeps its end date. Otherwise the year starts now, minus the unused part of the month.
    proration_billing_mode: trial ? 'do_not_bill' : 'prorated_immediately',
    on_payment_failure: 'prevent_change',
  })
}

export async function getPlanUpgrade(user: Parameters<typeof findOwnSubscription>[0]): Promise<PlanUpgrade & { subscriptionId?: string }> {
  const subscription = await findOwnSubscription(user)
  const trial = subscription?.status === 'trialing'
  if (!subscription || (!trial && subscription.status !== 'active')) return { plan: null, canceling: false, quote: null }

  const state = {
    subscriptionId: subscription.id,
    plan: planOf(subscription),
    canceling: subscription.scheduled_change?.action === 'cancel',
  } as const
  const renewsAt = subscription.next_billed_at
  if (state.plan !== 'monthly' || !process.env.PADDLE_PRICE_ID_PRO_YEARLY || subscription.scheduled_change
    || subscription.collection_mode !== 'automatic' || subscription.items?.length !== 1 || subscription.items[0].quantity !== 1
    || !renewsAt || Date.parse(renewsAt) - Date.now() <= LOCK_MS) return { ...state, quote: null }

  const { data: preview } = await paddleRequest<{ data: Preview }>(
    `/subscriptions/${encodeURIComponent(subscription.id)}/preview`,
    { method: 'PATCH', body: yearlyChange(trial) },
  )
  const totals = (trial ? preview.next_transaction : preview.immediate_transaction)?.details.totals
  const nextBilledAt = preview.next_billed_at
  if (!totals || !nextBilledAt || planOf(preview) !== 'yearly' || (trial
    ? preview.immediate_transaction || Date.parse(nextBilledAt) !== Date.parse(renewsAt)
    : Date.parse(nextBilledAt) <= Date.parse(renewsAt))) throw new Error('Unexpected upgrade preview')

  const price = Number(totals.total)
  const due = Number(totals.grand_total)
  const renewal = Number(preview.recurring_transaction_details.totals.total)
  if (![price, due, renewal].every(Number.isFinite)) throw new Error('Unexpected upgrade totals')
  return { ...state, quote: { currency: preview.currency_code, price, credit: price - due, due, renewal, trial, nextBilledAt } }
}

/** Charges the saved payment method. If the payment fails, Paddle keeps the monthly plan and this throws. */
export async function switchToYearly(subscriptionId: string, trial: boolean) {
  const { data } = await paddleRequest<{ data: PaddleSubscription }>(`/subscriptions/${encodeURIComponent(subscriptionId)}`, {
    method: 'PATCH',
    body: yearlyChange(trial),
  })
  if (planOf(data) !== 'yearly' || !data.next_billed_at) throw new Error('Unconfirmed plan change')
  return new Date(data.next_billed_at)
}
