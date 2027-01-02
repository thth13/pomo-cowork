import { createHash } from 'crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { isValidAnonymousId } from '@/lib/anonymousProfile'
import { hasActiveProAccess } from '@/lib/proAccess'

export function guestAccessKey(secret: string) {
  return createHash('sha256').update(secret).digest('hex')
}

export async function premiumRequestUserId(request: NextRequest) {
  const auth = request.headers.get('authorization')
  if (auth) return verifyToken(getTokenFromHeader(auth) ?? '', { allowGuest: true })?.userId
  const id = request.headers.get('x-anonymous-id')
  const secret = request.headers.get('x-guest-access')
  if (!isValidAnonymousId(id) || !secret) return null
  const access = await prisma.announcementReceipt.findFirst({
    where: { userId: id, guestKey: guestAccessKey(secret), user: { isAnonymous: true } },
    select: { user: { select: { isPro: true, proExpiresAt: true } } },
  })
  return hasActiveProAccess(access?.user) ? id : null
}

/** The user ID, or the response to send when the request has no active Pro access. */
export async function requireProUser(request: NextRequest): Promise<string | NextResponse> {
  const userId = await premiumRequestUserId(request)
  const user = userId ? await prisma.user.findUnique({ where: { id: userId }, select: { isPro: true, proExpiresAt: true } }) : null
  if (!userId || !user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return hasActiveProAccess(user) ? userId : NextResponse.json({ error: 'Pro access required' }, { status: 403 })
}
