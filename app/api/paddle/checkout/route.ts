import { NextRequest, NextResponse } from 'next/server'
import { holidayActive, holidayPrices, planFromId, type ProPlan } from '@/lib/proPricing'
import { hasActiveProAccess, hasLifetimeAccess } from '@/lib/proAccess'
import { getPaymentState } from '@/lib/paddleSubscription'
import { prisma } from '@/lib/db'
import { verifyToken, getTokenFromHeader } from '@/lib/auth'

export const dynamic = 'force-dynamic'

const PADDLE_API_URL =
  process.env.PADDLE_ENV === 'sandbox'
    ? 'https://sandbox-api.paddle.com'
    : 'https://api.paddle.com'

const PRICE_IDS: Record<ProPlan, string | undefined> = {
  monthly: process.env.PADDLE_PRICE_ID_PRO_MONTHLY,
  lifetime: process.env.PADDLE_PRICE_ID_PRO_LIFETIME,
  yearly: process.env.PADDLE_PRICE_ID_PRO_YEARLY,
}

export async function POST(request: NextRequest) {
  const authHeader = request.headers.get('authorization')
  const token = getTokenFromHeader(authHeader)
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const payload = verifyToken(token)
  if (!payload) return NextResponse.json({ error: 'Invalid token' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const plan = planFromId(body?.planId)
  if (!plan) return NextResponse.json({ error: 'Invalid plan' }, { status: 400 })
  const priceId = PRICE_IDS[plan]
  if (!priceId) return NextResponse.json({ error: 'Price unavailable' }, { status: 503 })

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: { id: true, email: true, isPro: true, proExpiresAt: true, paddleSubscriptionId: true },
  })
  if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 })

  const sale = holidayActive()
  // Lifetime replaces a running subscription, which activateLifetime then cancels.
  const upgrading = plan === 'lifetime' && hasActiveProAccess(user) && !hasLifetimeAccess(user)
  if (!upgrading && hasActiveProAccess(user) && (user.paddleSubscriptionId || !user.proExpiresAt)) {
    return NextResponse.json({ error: 'Subscription already active' }, { status: 409 })
  }
  if (body?.holidaySale && !sale) {
    return NextResponse.json({ error: 'Offer expired' }, { status: 409 })
  }
  // Paddle keeps retrying the unpaid subscription, so a new purchase could be charged on top of it.
  try {
    const { status } = await getPaymentState(user.paddleSubscriptionId)
    if (status === 'past_due' || (status === 'active' && !upgrading)) {
      return NextResponse.json({ error: 'Subscription exists', subscription: status }, { status: 402 })
    }
  } catch (error) {
    console.error('Paddle past due check failed:', error)
    return NextResponse.json({ error: 'Failed to create checkout' }, { status: 502 })
  }
  const transactionBody: Record<string, unknown> = {
    items: [{ price_id: priceId, quantity: 1 }],
    currency_code: sale ? 'USD' : undefined,
    discount: sale ? {
      description: plan === 'lifetime' ? 'Holiday sale 2026 – Lifetime' : 'Holiday sale 2026 – first paid period',
      type: 'flat',
      amount: String(holidayPrices[plan].discountCents),
      recur: false,
    } : undefined,
    custom_data: { userId: user.id, holiday2026: sale ? 'checkout' : undefined },
    customer: { email: user.email },
  }

  const paddleRes = await fetch(`${PADDLE_API_URL}/transactions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.PADDLE_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(transactionBody),
  })

  const paddleData = await paddleRes.json()
  if (!paddleRes.ok) {
    console.error('Paddle create transaction error:', paddleData)
    return NextResponse.json({ error: 'Failed to create checkout' }, { status: 502 })
  }

  return NextResponse.json({ transactionId: paddleData.data.id as string, holidaySale: sale })
}
