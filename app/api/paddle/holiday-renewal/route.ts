import { NextRequest, NextResponse } from 'next/server'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { HOLIDAY_CLAIMED } from '@/lib/paywallEventTypes'
import { hasActiveProAccess } from '@/lib/proAccess'
import { holidayActive, holidayPrices, type HolidayRenewal } from '@/lib/proPricing'

export const dynamic = 'force-dynamic'

// Avoid holding a database connection while waiting for Paddle.
const pending = new Set<string>()

const baseUrl = process.env.PADDLE_ENV === 'sandbox'
  ? 'https://sandbox-api.paddle.com'
  : 'https://api.paddle.com'

interface Subscription {
  id: string
  status: string
  currency_code: string
  customer_id: string
  collection_mode: string
  scheduled_change: unknown
  next_billed_at: string | null
  items: { price: { id: string }; quantity: number }[]
  discount: { id: string } | null
  custom_data: {
    userId?: string
    holiday2026?: { discountId: string; renewal: string; percent?: number } | 'checkout'
    [key: string]: unknown
  } | null
}

async function paddle<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(baseUrl + path, {
    method,
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${process.env.PADDLE_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok || !result.data) throw new Error(result.error?.code ?? 'Paddle request failed')
  return result.data
}

// A free trial can have a completed zero-value checkout. Check the customer's
// history, including earlier subscriptions, before offering a plan change.
async function hasNoCharges(sub: Subscription) {
  if (!sub.customer_id?.startsWith('ctm_')) return false
  type Transaction = {
    id: string
    discount_id: string | null
    subscription_id: string | null
    details: { totals: { grand_total: string } }
    payments: { status: string; amount: string }[]
  }
  const query = new URLSearchParams({ customer_id: sub.customer_id, status: 'paid,completed', per_page: '30' })
  let foundCheckout = false
  for (;;) {
    const transactions = await paddle<Transaction[]>('/transactions?' + query)
    for (const tx of transactions) {
      if (tx.details.totals.grand_total !== '0'
        || tx.payments.some(payment => payment.status === 'captured' && payment.amount !== '0')) return false
      // Only replace a checkout promotion if it still matches the original transaction.
      if (tx.subscription_id === sub.id && (!sub.discount || tx.discount_id === sub.discount.id)) foundCheckout = true
    }
    if (transactions.length < 30) return foundCheckout
    const cursor = transactions[transactions.length - 1].id
    if (!cursor || cursor === query.get('after')) return false
    query.set('after', cursor)
  }
}

const trialClaimPrefix = (id: string) => 'holiday2026:' + id + ':trial:'

async function offerFor(sub: Subscription, userId: string): Promise<HolidayRenewal | null> {
  const trial = sub.status === 'trialing'
  const date = sub.next_billed_at
  if (sub.custom_data?.userId !== userId || (!trial && sub.status !== 'active') || sub.scheduled_change
    || sub.collection_mode !== 'automatic' || !date || !(Date.parse(date) > Date.now())
    || sub.items.length !== 1 || sub.items[0].quantity !== 1) return null

  const priceId = sub.items[0].price.id
  const plan = priceId === process.env.PADDLE_PRICE_ID_PRO_YEARLY ? 'yearly'
    : priceId === process.env.PADDLE_PRICE_ID_PRO_MONTHLY ? 'monthly' : null
  if (!plan || !priceId) return null

  // Never replace another promotion or grant a second period after redemption.
  const marker = sub.custom_data.holiday2026
  // Trial updates omit custom_data. Keep the confirmed discount ID in the
  // claim event so redemption also blocks a second offer after activation.
  if (trial || (!marker && !sub.discount)) {
    const prefix = trialClaimPrefix(sub.id)
    const claim = await prisma.paywallEvent.findFirst({
      where: { userId, event: HOLIDAY_CLAIMED, id: { startsWith: prefix } },
      select: { id: true, plan: true },
    })
    if (claim) {
      if (!trial || !sub.discount || claim.id !== prefix + sub.discount.id || claim.plan !== plan) return null
      return { plan, trial, currency: sub.currency_code, nextBilledAt: date, claimed: true }
    }
  }
  if (trial) {
    if ((marker && marker !== 'checkout') || (sub.discount && marker !== 'checkout')
      || Date.parse(date) - Date.now() <= 30 * 60_000
      || !process.env.PADDLE_PRICE_ID_PRO_YEARLY || !process.env.PADDLE_PRICE_ID_PRO_MONTHLY
      || !await hasNoCharges(sub)) return null
    return { plan, trial, currency: sub.currency_code, nextBilledAt: date, claimed: false }
  }
  if (marker === 'checkout') return null
  if (marker) {
    if (!sub.discount || marker.discountId !== sub.discount.id || marker.renewal !== date) return null
    // Claims made before the rate change didn't store the original percentage.
    const claimedPercent = marker.percent ?? (plan === 'yearly' ? 60 : 50)
    return { plan, nextBilledAt: date, claimed: true, claimedPercent }
  }
  // Paddle locks subscription changes shortly before renewal.
  if (sub.discount || Date.parse(date) - Date.now() <= 30 * 60_000) return null
  return { plan, nextBilledAt: date, claimed: false }
}

async function handle(request: NextRequest) {
  const token = getTokenFromHeader(request.headers.get('authorization'))
  const auth = token && verifyToken(token)
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const unavailable = () => NextResponse.json({ offer: null }, { status: request.method === 'GET' ? 200 : 409 })
  if (!holidayActive()) return unavailable()

  const claiming = request.method === 'POST'
  const expected = claiming ? await request.json().catch(() => null) : null
  if (claiming) {
    if (!expected?.plan || !expected.nextBilledAt) return unavailable()
    if (pending.has(auth.userId)) return NextResponse.json({ error: 'Claim pending' }, { status: 429 })
    pending.add(auth.userId)
  }
  try {
    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: { id: true, isPro: true, proExpiresAt: true, paddleSubscriptionId: true, paddleCancelAt: true },
    })
    if (!user?.paddleSubscriptionId || user.paddleCancelAt || !hasActiveProAccess(user)) return unavailable()
    // Older transaction webhooks stored txn_ instead of the linked sub_ ID.
    let subscriptionId = user.paddleSubscriptionId
    if (subscriptionId.startsWith('txn_')) {
      const transaction = await paddle<{ subscription_id: string | null }>(
        '/transactions/' + encodeURIComponent(subscriptionId)
      )
      if (!transaction.subscription_id) return unavailable()
      subscriptionId = transaction.subscription_id
    }
    if (!subscriptionId.startsWith('sub_')) return unavailable()
    const path = '/subscriptions/' + encodeURIComponent(subscriptionId)
    const sub = await paddle<Subscription>(path)
    const offer = await offerFor(sub, user.id)
    if (!offer || sub.id !== subscriptionId) return unavailable()
    if (!claiming || offer.claimed) return NextResponse.json({ offer }, {
      headers: { 'Cache-Control': 'private, no-store' },
    })
    if (expected?.plan !== offer.plan || expected.nextBilledAt !== offer.nextBilledAt) return unavailable()

    if (Boolean(expected.trial) !== Boolean(offer.trial)) return unavailable()
    const target: unknown = expected.targetPlan ?? offer.plan
    if ((target !== 'monthly' && target !== 'yearly') || (!offer.trial && target !== offer.plan)) return unavailable()
    const priceId = target === 'yearly' ? process.env.PADDLE_PRICE_ID_PRO_YEARLY : process.env.PADDLE_PRICE_ID_PRO_MONTHLY
    if (!priceId) return unavailable()

    // Paddle only accepts recurring discounts on existing subscriptions.
    const flat = offer.trial && sub.currency_code === 'USD'
    const amount = flat ? holidayPrices[target].discountCents : holidayPrices[target].percent
    const discount = await paddle<{
      id: string; recur: boolean; maximum_recurring_intervals: number | null; amount: string; type: string
    }>('/discounts', 'POST', {
      mode: 'custom',
      description: 'Holiday 2026 – next Pro renewal only',
      type: flat ? 'flat' : 'percentage',
      currency_code: flat ? 'USD' : undefined,
      amount: String(amount),
      enabled_for_checkout: false,
      restrict_to: [priceId],
      recur: true,
      maximum_recurring_intervals: 1,
      usage_limit: 1,
    })
    if (!discount.id || !discount.recur || discount.maximum_recurring_intervals !== 1
      || discount.type !== (flat ? 'flat' : 'percentage') || Number(discount.amount) !== amount) {
      throw new Error('Unexpected discount terms')
    }

    const changes = {
      discount: { id: discount.id, effective_from: 'next_billing_period' },
      proration_billing_mode: 'do_not_bill',
      ...(offer.trial ? { items: [{ price_id: priceId, quantity: 1 }] } : {}),
    }
    if (offer.trial) {
      // Preview the combined update. Never switch the plan separately if
      // Paddle rejects the discount or changes the end of the free trial.
      const preview = await paddle<Subscription & {
        immediate_transaction: unknown
        next_transaction: { details: { totals: { discount: string } } } | null
      }>(path + '/preview', 'PATCH', changes)
      const saving = Number(preview.next_transaction?.details.totals.discount)
      if (preview.immediate_transaction || preview.next_billed_at !== offer.nextBilledAt
        || preview.items[0]?.price.id !== priceId || (flat ? saving !== amount : !(saving > 0))) {
        throw new Error('Unexpected trial preview')
      }
    }

    // Recheck after discount creation in case a different tab or a billing
    // administrator changed the subscription in the meantime.
    const latest = await paddle<Subscription>(path)
    const current = await offerFor(latest, user.id)
    if (!holidayActive() || !current || current.trial !== offer.trial || current.plan !== offer.plan || current.nextBilledAt !== offer.nextBilledAt) {
      return unavailable()
    }
    if (current.claimed) return NextResponse.json({ offer: current })
    if (latest.discount?.id !== sub.discount?.id || latest.customer_id !== sub.customer_id
      || latest.currency_code !== sub.currency_code) return unavailable()
    const updated = await paddle<Subscription>(path, 'PATCH', offer.trial ? changes : {
      ...changes,
      custom_data: {
        ...latest.custom_data,
        holiday2026: { discountId: discount.id, renewal: offer.nextBilledAt, percent: Number(discount.amount) },
      },
    })
    if (updated.id !== sub.id || updated.status !== sub.status || updated.next_billed_at !== offer.nextBilledAt
      || updated.items.length !== 1 || updated.items[0].price.id !== priceId || updated.discount?.id !== discount.id) {
      throw new Error('Unconfirmed renewal')
    }
    const confirmed: HolidayRenewal | null = offer.trial
      ? { ...offer, plan: target, claimed: true }
      : await offerFor(updated, user.id)
    if (!confirmed?.claimed) throw new Error('Unconfirmed discount')
    // Record only Paddle-confirmed changes.
    const pagePath = expected.pagePath
    try {
      await prisma.paywallEvent.createMany({
        data: [{
          id: offer.trial ? trialClaimPrefix(subscriptionId) + discount.id : 'holiday2026:' + subscriptionId,
          event: HOLIDAY_CLAIMED,
          userId: user.id,
          isAuthenticated: true,
          plan: confirmed.plan,
          pagePath: typeof pagePath === 'string' && pagePath.startsWith('/') && pagePath.length <= 500
            ? pagePath : request.nextUrl.pathname,
        }],
        skipDuplicates: true,
      })
    } catch (error) {
      // A logging outage must not turn an applied discount into a checkout error.
      console.error('Could not log confirmed holiday renewal', user.id, confirmed.plan, error)
    }
    return NextResponse.json({ offer: confirmed })
  } catch (error) {
    console.error('Holiday renewal:', error instanceof Error ? error.message : 'Request failed')
    return NextResponse.json({ error: 'Renewal unavailable' }, { status: 502 })
  } finally {
    if (claiming) pending.delete(auth.userId)
  }
}

export const GET = handle
export const POST = handle
