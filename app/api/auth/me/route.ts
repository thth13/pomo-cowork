import { recordUserCountry } from '@/lib/userCountry'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { comparePasswords, verifyToken, getTokenFromHeader } from '@/lib/auth'
import { exchangeAppleCode } from '@/lib/appleSignIn'
import { exchangeGoogleCode } from '@/lib/googleCode'
import { deleteAccount } from '@/lib/deleteAccount'
import { syncExpiredProStatus } from '@/lib/pro'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization')
    const token = getTokenFromHeader(authHeader)

    if (!token) {
      return NextResponse.json(
        { error: 'Token not provided' },
        { status: 401 }
      )
    }

    const payload = verifyToken(token, { allowGuest: true })
    if (!payload) {
      return NextResponse.json(
        { error: 'Invalid token' },
        { status: 401 }
      )
    }

    // Get user from database
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      include: {
        settings: true
      }
    })

    // A deleted account signs out its remaining devices.
    if (!user) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 401 }
      )
    }

    // Carried with the session so the feedback badge needs no request of its own.
    const [supportUnread] = await Promise.all([
      user.isAnonymous ? 0 : prisma.supportReply.count({
        where: { fromTeam: true, readAt: null, supportMessage: { userId: user.id } },
      }).catch((error) => {
        console.error('Support unread count failed:', error)
        return 0
      }),
      recordUserCountry(request, user.id),
    ])

    const syncedUser = await syncExpiredProStatus(user)

    // Remove password from response
    const { password: _, countryCode: _countryCode, ...userWithoutPassword } = syncedUser

    return NextResponse.json({ ...userWithoutPassword, supportUnread })

  } catch (error) {
    console.error('Auth check error:', error)
    return NextResponse.json(
      { error: 'Server error' },
      { status: 500 }
    )
  }
}

// Permanently deletes the signed-in account. The password, or a fresh Apple or Google sign-in, confirms that its owner is asking.
export async function DELETE(request: NextRequest) {
  try {
    const token = getTokenFromHeader(request.headers.get('authorization'))
    const payload = token ? verifyToken(token) : null
    const user = payload && await prisma.user.findUnique({ where: { id: payload.userId }, select: { id: true, email: true, password: true } })
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const body = (await request.json().catch(() => null)) as { password?: unknown; appleCode?: unknown; googleCode?: unknown; codeVerifier?: unknown } | null
    // Accounts created with Apple or Google have no password their owner knows.
    if (body?.appleCode !== undefined) {
      const profile = await exchangeAppleCode(body.appleCode)
      const identity = profile && await prisma.appleIdentity.findUnique({ where: { id: profile.id }, select: { userId: true } })
      if (identity?.userId !== user.id) {
        return NextResponse.json({ error: 'This Apple Account does not match your profile.' }, { status: 403 })
      }
      await deleteAccount(user.id)
      return NextResponse.json({ success: true })
    }
    if (body?.googleCode !== undefined) {
      const profile = await exchangeGoogleCode(request, body.googleCode, body.codeVerifier)
      if (profile?.email.toLowerCase() !== user.email.toLowerCase()) {
        return NextResponse.json({ error: 'This Google account does not match your profile.' }, { status: 403 })
      }
      await deleteAccount(user.id)
      return NextResponse.json({ success: true })
    }
    if (typeof body?.password !== 'string' || !await comparePasswords(body.password, user.password)) {
      // Not 401: the session itself is still valid.
      return NextResponse.json({ error: 'Wrong password', fieldErrors: { password: 'Wrong password' } }, { status: 403 })
    }

    await deleteAccount(user.id)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Account deletion failed:', error)
    return NextResponse.json({ error: 'Could not delete the account. Please try again or contact support.' }, { status: 500 })
  }
}
