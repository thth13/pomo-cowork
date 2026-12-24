import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { verifyToken, getTokenFromHeader } from '@/lib/auth'
import { findSubscriptionForUser, getScheduledCancelAt, paddleRequest, type PaddleSubscription } from '@/lib/paddleSubscription'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization')
    const token = getTokenFromHeader(authHeader)
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const payload = verifyToken(token)
    if (!payload) return NextResponse.json({ error: 'Invalid token' }, { status: 401 })

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        email: true,
        paddleSubscriptionId: true,
      },
    })

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const subscription = await findSubscriptionForUser(user)
    if (!subscription) {
      return NextResponse.json({ error: 'Active subscription not found' }, { status: 404 })
    }

    if (subscription.scheduled_change?.action === 'cancel') {
      const paddleCancelAt = getScheduledCancelAt(subscription)

      await prisma.user.update({
        where: { id: user.id },
        data: {
          paddleSubscriptionId: subscription.id,
          paddleCancelAt: paddleCancelAt ? new Date(paddleCancelAt) : null,
        },
      })

      return NextResponse.json({
        success: true,
        alreadyScheduled: true,
        paddleSubscriptionId: subscription.id,
        paddleCancelAt,
        cancelUrl: subscription.management_urls?.cancel ?? null,
      })
    }

    const response = await paddleRequest<{ data: PaddleSubscription }>(`/subscriptions/${subscription.id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ effective_from: 'next_billing_period' }),
    })

    const canceledSubscription = response.data
    const paddleCancelAt = getScheduledCancelAt(canceledSubscription)

    await prisma.user.update({
      where: { id: user.id },
      data: {
        paddleSubscriptionId: canceledSubscription.id,
        paddleCancelAt: paddleCancelAt ? new Date(paddleCancelAt) : null,
      },
    })

    return NextResponse.json({
      success: true,
      paddleSubscriptionId: canceledSubscription.id,
      paddleCancelAt,
      cancelUrl: canceledSubscription.management_urls?.cancel ?? null,
    })
  } catch (error) {
    console.error('Cancel subscription route error:', error)
    if (error instanceof Error && (error as Error & { code?: string }).code === 'paddle_forbidden') {
      return NextResponse.json(
        { error: 'not authorized to cancel subscription', code: 'paddle_forbidden' },
        { status: 403 }
      )
    }
    return NextResponse.json({ error: 'Failed to cancel subscription' }, { status: 500 })
  }
}
