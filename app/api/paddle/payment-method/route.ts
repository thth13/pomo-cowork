import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { verifyToken, getTokenFromHeader } from '@/lib/auth'
import { getPaymentState } from '@/lib/paddleSubscription'

export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'private, no-store' }

// Paddle's page both saves the new payment method and collects the overdue payment.
// Its link carries a temporary token, so ask for it again right before opening it.
export async function GET(request: NextRequest) {
  const token = getTokenFromHeader(request.headers.get('authorization'))
  const payload = token && verifyToken(token)
  if (!payload) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { paddleSubscriptionId: true },
    })
    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 })

    return NextResponse.json(await getPaymentState(user.paddleSubscriptionId), { headers })
  } catch (error) {
    console.error('Payment method route error:', error)
    return NextResponse.json({ error: 'Could not check the subscription' }, { status: 502 })
  }
}
