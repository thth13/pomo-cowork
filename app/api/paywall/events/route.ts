import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { isValidAnonymousId } from '@/lib/anonymousProfile'
import { VISITOR_COOKIE } from '@/lib/guestVisits'
import { GET_PRO_CLICK, HOLIDAY_CLAIMED, HOLIDAY_PURCHASE, PRO_PURCHASE, isPaywallEvent, tracksVisitor } from '@/lib/paywallEventTypes'

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  if (
    !body ||
    !isPaywallEvent(body.event) ||
    body.event === HOLIDAY_CLAIMED ||
    body.event === HOLIDAY_PURCHASE ||
    body.event === PRO_PURCHASE ||
    (body.event === GET_PRO_CLICK && body.plan != null) ||
    typeof body.pagePath !== 'string' ||
    !body.pagePath.startsWith('/') ||
    body.pagePath.length > 500 ||
    (body.plan != null && body.plan !== 'monthly' && body.plan !== 'yearly' && body.plan !== 'lifetime') ||
    (['paywall_checkout_click', 'holiday_plan_click', 'holiday_claim_click'].includes(body.event) && body.plan == null)
  ) {
    return NextResponse.json({ error: 'Invalid event' }, { status: 400 })
  }

  try {
    const token = getTokenFromHeader(request.headers.get('authorization'))
    const payload = token ? verifyToken(token) : null
    const user = payload?.userId
      ? await prisma.user.findUnique({
          where: { id: payload.userId },
          select: { id: true, isAnonymous: true },
        })
      : null

    const guest = body.visitorId ?? request.cookies.get(VISITOR_COOKIE)?.value
    const visitorId = tracksVisitor(body.event) && !user && isValidAnonymousId(guest) && guest.length <= 80
      ? guest : null
    await prisma.paywallEvent.create({
      data: {
        event: body.event,
        plan: body.plan ?? null,
        pagePath: body.pagePath,
        userId: user?.id ?? null,
        visitorId,
        isAuthenticated: !!user && !user.isAnonymous,
      },
    })

    return NextResponse.json({ ok: true }, { status: 201 })
  } catch (error) {
    console.error('Save paywall event error:', error)
    return NextResponse.json({ error: 'Could not save event' }, { status: 500 })
  }
}
