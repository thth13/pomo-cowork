import { createHash } from 'crypto'
import type { NextRequest } from 'next/server'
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
