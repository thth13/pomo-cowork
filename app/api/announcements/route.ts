import { guestAccessKey, premiumRequestUserId } from '@/lib/premiumRequest'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { isValidAnonymousId } from '@/lib/anonymousProfile'
import { ensureAnonymousUser } from '@/lib/anonymousServer'
import { hasActiveProAccess } from '@/lib/proAccess'
import { announcements } from '@/lib/announcements'

export const dynamic = 'force-dynamic'
const json = (value: unknown, status = 200) => NextResponse.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } })

async function audience(request: NextRequest) {
  const auth = request.headers.get('authorization')
  const id = auth ? verifyToken(getTokenFromHeader(auth) ?? '')?.userId : request.headers.get('x-anonymous-id')
  if (!id || (!auth && !isValidAnonymousId(id))) return null
  const user = await prisma.user.findUnique({ where: { id }, select: { createdAt: true, isAnonymous: true, isPro: true, proExpiresAt: true } })
  if ((auth && !user) || (!auth && user && !user.isAnonymous)) return null
  const visit = await prisma.guestVisit.findFirst({
    where: auth ? { identity: { userId: id } } : { id, identity: { OR: [{ userId: null }, { userId: id }] } },
    orderBy: { createdAt: 'asc' }, select: { createdAt: true },
  })
  if (!auth && !visit && !user) return null
  const firstSeen = visit && (!user || visit.createdAt < user.createdAt) ? visit.createdAt : user!.createdAt
  return { id, guest: !auth, firstSeen, user }
}

export async function GET(request: NextRequest) {
  const viewer = await audience(request)
  if (!viewer) return json({ items: [], guestAccess: null })
  const rows = await prisma.announcement.findMany({
    where: { id: { in: Object.keys(announcements) }, publishedAt: { gte: viewer.firstSeen, lte: new Date() }, receipts: { none: { userId: viewer.id } } },
    orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }], select: { id: true },
  })
  const pro = hasActiveProAccess(viewer.user)
  // A visit alone allocates an anonymous ID, but only a guest profile has a user row.
  const guestProfile = viewer.guest && viewer.user?.isAnonymous
    && (!pro || await premiumRequestUserId(request) === viewer.id)
  return json({ items: rows.map(({ id }) => ({ id, offer: !pro && Boolean(announcements[id]?.offer) })),
    accountHasPro: viewer.guest ? undefined : pro,
    guestAccess: guestProfile ? { id: viewer.id, isPro: pro, proExpiresAt: pro ? viewer.user?.proExpiresAt : null } : null })
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  if (typeof body?.id !== 'string' || !Object.hasOwn(announcements, body.id) || !['open', 'dismiss'].includes(body.action)) return json({}, 400)
  const definition = announcements[body.id]!
  const viewer = await audience(request)
  if (!viewer) return json({}, 403)
  const publication = await prisma.announcement.findUnique({ where: { id: body.id } })
  if (!publication || publication.publishedAt < viewer.firstSeen || publication.publishedAt > new Date()) return json({}, 403)
  if (!viewer.user && !await ensureAnonymousUser(prisma, viewer.id)) return json({}, 403)

  const secret = request.headers.get('x-guest-access')
  if (viewer.guest && body.action === 'open' && (!secret || !/^[a-f0-9]{64}$/.test(secret))) return json({}, 403)
  const result = await prisma.$transaction(async tx => {
    // Serialize dismiss/open and subscription updates against the same profile.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${viewer.id} FOR UPDATE`
    const user = await tx.user.findUnique({ where: { id: viewer.id }, select: { isAnonymous: true, isPro: true, proExpiresAt: true } })
    if (!user || viewer.guest && !user.isAnonymous) return null
    const key = { userId: viewer.id, announcementId: publication.id }
    const previous = await tx.announcementReceipt.findUnique({ where: { userId_announcementId: key } })
    if (previous) {
      if (viewer.guest && previous.guestKey && (!secret || guestAccessKey(secret) !== previous.guestKey)) return null
      return { action: previous.action, premiumUntil: previous.premiumUntil, access: user }
    }
    const premiumUntil = body.action === 'open' && definition.offer && !hasActiveProAccess(user)
      ? new Date(Date.now() + definition.offer.days * 86_400_000) : null
    if (premiumUntil) await tx.user.update({ where: { id: viewer.id }, data: { isPro: true, proExpiresAt: premiumUntil } })
    await tx.announcementReceipt.create({ data: { ...key, action: body.action, premiumUntil, guestKey: viewer.guest && secret && body.action === 'open' ? guestAccessKey(secret) : null } })
    return { action: body.action, premiumUntil, access: premiumUntil ? { isPro: true, proExpiresAt: premiumUntil } : user }
  })
  return result ? json(result) : json({}, 403)
}
