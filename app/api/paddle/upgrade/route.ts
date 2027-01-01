import { NextRequest, NextResponse } from 'next/server'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { subscriptionUser } from '@/lib/paddleAccess'
import { getPlanUpgrade, switchToYearly } from '@/lib/paddleUpgrade'
import { hasActiveProAccess, hasLifetimeAccess } from '@/lib/proAccess'

export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'private, no-store' }
const PAYMENT_ERRORS = new Set(['subscription_payment_declined', 'subscription_missing_payment_method_cannot_update'])

// Avoid holding a database connection while waiting for Paddle.
const pending = new Set<string>()

async function findUser(request: NextRequest) {
  const token = getTokenFromHeader(request.headers.get('authorization'))
  const payload = token && verifyToken(token)
  return payload ? prisma.user.findUnique({
    where: { id: payload.userId },
    select: { id: true, email: true, isPro: true, proExpiresAt: true, paddleSubscriptionId: true },
  }) : null
}

/** The current plan and, for monthly subscribers, what switching to yearly costs right now. */
export async function GET(request: NextRequest) {
  try {
    const user = await findUser(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!hasActiveProAccess(user) || hasLifetimeAccess(user)) {
      return NextResponse.json({ plan: null, canceling: false, quote: null }, { headers })
    }
    const { plan, canceling, quote } = await getPlanUpgrade(user)
    return NextResponse.json({ plan, canceling, quote }, { headers })
  } catch (error) {
    console.error('Plan upgrade quote:', error)
    return NextResponse.json({ error: 'Could not check the subscription' }, { status: 502 })
  }
}

export async function POST(request: NextRequest) {
  let userId: string | undefined
  try {
    const user = await findUser(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (pending.has(user.id)) return NextResponse.json({ error: 'Upgrade pending' }, { status: 429 })
    pending.add(userId = user.id)

    const expected = await request.json().catch(() => null)
    if (!hasActiveProAccess(user) || hasLifetimeAccess(user)) {
      return NextResponse.json({ error: 'Plan changed' }, { status: 409 })
    }
    const { subscriptionId, plan, quote } = await getPlanUpgrade(user)
    // Never charge an amount that the user has not seen: the credit shrinks as the month passes.
    if (!subscriptionId || !quote || expected?.due !== quote.due || expected.currency !== quote.currency
      || expected.trial !== quote.trial) {
      return NextResponse.json({ error: 'Plan changed', plan }, { status: 409 })
    }

    const proExpiresAt = await switchToYearly(subscriptionId, quote.trial)
    try {
      await prisma.user.updateMany({
        where: subscriptionUser(user.id),
        data: { isPro: true, proExpiresAt, paddleSubscriptionId: subscriptionId, paddleCancelAt: null },
      })
    } catch (error) {
      // The payment went through, and its webhook will store the same date.
      console.error('Could not store yearly plan', user.id, error)
    }
    return NextResponse.json({ success: true, proExpiresAt })
  } catch (error) {
    console.error('Plan upgrade:', error)
    if (PAYMENT_ERRORS.has((error as { code?: string }).code ?? '')) {
      return NextResponse.json({ error: 'Payment declined' }, { status: 402 })
    }
    return NextResponse.json({ error: 'Upgrade failed' }, { status: 502 })
  } finally {
    if (userId) pending.delete(userId)
  }
}
