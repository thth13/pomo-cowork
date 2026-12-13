import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { isAdminUser } from '@/lib/admin'
import { addMonths } from 'date-fns'

export const dynamic = 'force-dynamic'

const getAdminUser = async (request: NextRequest) => {
  const authHeader = request.headers.get('authorization')
  const token = getTokenFromHeader(authHeader)

  if (!token) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }

  const payload = verifyToken(token)
  if (!payload) {
    return { error: NextResponse.json({ error: 'Invalid token' }, { status: 401 }) }
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: { id: true, email: true },
  })

  if (!user || !isAdminUser(user)) {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  }

  return { user }
}

export async function GET(request: NextRequest) {
  try {
    const adminResult = await getAdminUser(request)
    if (adminResult.error) {
      return adminResult.error
    }

    const now = new Date()
    const users = await prisma.user.findMany({
      where: {
        isPro: true,
        OR: [{ proExpiresAt: null }, { proExpiresAt: { gt: now } }],
      },
      orderBy: [{ proExpiresAt: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        username: true,
        email: true,
        avatarUrl: true,
        proExpiresAt: true,
        paddleSubscriptionId: true,
        paddleCancelAt: true,
        createdAt: true,
        lastSeenAt: true,
      },
    })

    return NextResponse.json(users.map(({ paddleSubscriptionId, paddleCancelAt, ...user }) => ({
      ...user,
      managedByPaddle: paddleSubscriptionId !== null || (paddleCancelAt !== null && paddleCancelAt > now),
    })), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('Failed to load pro users', error)
    return NextResponse.json({ error: 'Failed to load pro users' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const adminResult = await getAdminUser(request)
    if (adminResult.error) return adminResult.error

    const body = await request.json().catch(() => null)
    const userId = typeof body?.userId === 'string' ? body.userId.trim() : ''
    const expiry = body?.proExpiresAt
    if (!userId || (expiry !== null && (typeof expiry !== 'string' || !Number.isFinite(Date.parse(expiry))))) {
      return NextResponse.json({ error: 'Select a Premium account to revoke.' }, { status: 400 })
    }

    const now = new Date()
    const revoked = await prisma.$transaction(async tx => {
      // Check the displayed entitlement at write time so a renewal wins over a stale dialog.
      const result = await tx.user.updateMany({
        where: {
          id: userId,
          isPro: true,
          proExpiresAt: expiry === null ? null : new Date(expiry),
          paddleSubscriptionId: null,
          OR: [{ paddleCancelAt: null }, { paddleCancelAt: { lte: now } }],
        },
        data: { isPro: false, proExpiresAt: null },
      })
      if (!result.count) return false
      await tx.notification.updateMany({
        where: { userId, type: 'PREMIUM_GRANTED', readAt: null },
        data: { readAt: now },
      })
      return true
    })

    if (!revoked) {
      return NextResponse.json({ error: 'Premium changed or is managed by Paddle. Refresh the list before trying again.' }, { status: 409 })
    }
    return new NextResponse(null, { status: 204 })
  } catch (error) {
    console.error('Failed to revoke Premium', error)
    return NextResponse.json({ error: 'Could not revoke Premium. Please try again.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const adminResult = await getAdminUser(request)
    if (adminResult.error) {
      return adminResult.error
    }

    const body = await request.json().catch(() => null)
    const username = typeof body?.username === 'string' ? body.username.trim() : ''
    const message = typeof body?.message === 'string' ? body.message.trim() : ''

    if (!username) {
      return NextResponse.json({ error: 'Username is required' }, { status: 400 })
    }

    if (!message || message.length > 2000) {
      return NextResponse.json({ error: 'Message must contain between 1 and 2000 characters' }, { status: 400 })
    }

    const user = await prisma.user.findFirst({
      where: {
        username: {
          equals: username,
          mode: 'insensitive',
        },
        isAnonymous: false,
      },
      select: {
        id: true,
        username: true,
        email: true,
        avatarUrl: true,
        isPro: true,
        proExpiresAt: true,
        createdAt: true,
        lastSeenAt: true,
      },
    })

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    if (user.isPro && !user.proExpiresAt) {
      return NextResponse.json({
        status: 'already_lifetime',
        user,
      })
    }

    const now = new Date()
    const startsAt =
      user.isPro && user.proExpiresAt && user.proExpiresAt > now ? user.proExpiresAt : now
    const proExpiresAt = addMonths(startsAt, 1)

    const updatedUser = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        // A grant calculated before a concurrent revocation must not restore the old balance.
        where: { id: user.id, isPro: user.isPro, proExpiresAt: user.proExpiresAt },
        data: {
          isPro: true,
          proExpiresAt,
        },
        select: {
          id: true,
          username: true,
          email: true,
          avatarUrl: true,
          proExpiresAt: true,
          createdAt: true,
          lastSeenAt: true,
        },
      })
      await tx.notification.create({
        data: {
          userId: user.id,
          type: 'PREMIUM_GRANTED',
          title: 'You have received Premium',
          message,
        },
      })
      return updated
    })

    return NextResponse.json({
      status: 'granted',
      user: updatedUser,
    })
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'P2025') {
      return NextResponse.json({ error: 'Premium changed. Refresh the list before granting access.' }, { status: 409 })
    }
    console.error('Failed to grant pro access', error)
    return NextResponse.json({ error: 'Failed to grant pro access' }, { status: 500 })
  }
}
