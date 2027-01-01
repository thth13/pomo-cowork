import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { isAdminUser } from '@/lib/admin'
import { Prisma } from '@prisma/client'
import { GET_PRO_CLICK, HOLIDAY_PURCHASE, PRO_PURCHASE, holidayEvents, holidayMetrics, isPaywallEvent, paywallEvents, type HolidayStats } from '@/lib/paywallEventTypes'

export const dynamic = 'force-dynamic'

export async function DELETE(request: NextRequest) {
  try {
    const token = getTokenFromHeader(request.headers.get('authorization'))
    const payload = token ? verifyToken(token) : null
    if (!payload) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const admin = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, email: true },
    })
    if (!admin || !isAdminUser(admin)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const id = request.nextUrl.searchParams.get('id')?.trim()
    if (!id) return NextResponse.json({ error: 'Event ID is required' }, { status: 400 })

    // Idempotent when another administrator has already removed this event.
    await prisma.paywallEvent.deleteMany({ where: { id } })
    return new NextResponse(null, { status: 204 })
  } catch (error) {
    console.error('Delete paywall event error:', error)
    return NextResponse.json({ error: 'Could not delete event' }, { status: 500 })
  }
}

export async function GET(request: NextRequest) {
  try {
    const token = getTokenFromHeader(request.headers.get('authorization'))
    const payload = token ? verifyToken(token) : null
    if (!payload) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const admin = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, email: true },
    })
    if (!admin || !isAdminUser(admin)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const requestedPage = Number(request.nextUrl.searchParams.get('page') ?? 1)
    if (!Number.isSafeInteger(requestedPage) || requestedPage < 1) {
      return NextResponse.json({ error: 'Invalid page' }, { status: 400 })
    }

    const filter = request.nextUrl.searchParams.get('event')
    if (filter !== null && filter !== 'holiday' && filter !== 'purchases' && !isPaywallEvent(filter)) {
      return NextResponse.json({ error: 'Invalid event filter' }, { status: 400 })
    }

    const pageSize = 50
    // Merge guest clicks with a later linked account for the count only.
    const [getPro] = await prisma.$queryRaw<{ clicks: number; uniqueVisitors: number; unidentified: number }[]>`
      SELECT COUNT(*)::int AS clicks,
        COUNT(DISTINCT COALESCE(e."userId", v."userId", e."visitorId"))::int AS "uniqueVisitors",
        COUNT(*) FILTER (WHERE e."userId" IS NULL AND e."visitorId" IS NULL)::int AS unidentified
      FROM paywall_events e
      LEFT JOIN visitor_identities v ON v.id = e."visitorId"
      WHERE e.event = ${GET_PRO_CLICK}
    `
    // Use the full campaign history regardless of table filters or pagination.
    const counts = await prisma.$queryRaw<{ event: keyof HolidayStats; users: number }[]>`
      SELECT e.event, COUNT(DISTINCT COALESCE(e."userId", v."userId", e."visitorId"))::int AS users
      FROM paywall_events e
      LEFT JOIN visitor_identities v ON v.id = e."visitorId"
      WHERE e.event IN (${Prisma.join([...holidayMetrics])})
      GROUP BY e.event
    `
    const holiday: HolidayStats = {
      holiday_modal_open: 0, holiday_navbar_click: 0, holiday_purchase: 0, holiday_renewal_claimed: 0,
    }
    for (const row of counts) holiday[row.event] = row.users

    // Retired events stay in the database but are not listed.
    const where = filter === 'holiday' ? { event: { in: [...holidayEvents] } }
      : filter === 'purchases' ? { event: { in: [PRO_PURCHASE, HOLIDAY_PURCHASE] } }
      : filter ? { event: filter } : { event: { in: [...paywallEvents] } }
    const total = filter === GET_PRO_CLICK ? getPro.clicks : await prisma.paywallEvent.count({ where })
    const page = Math.min(requestedPage, Math.max(1, Math.ceil(total / pageSize)))
    const events = await prisma.paywallEvent.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        event: true,
        plan: true,
        pagePath: true,
        isAuthenticated: true,
        userId: true,
        visitorId: true,
        createdAt: true,
        user: { select: { id: true, username: true, email: true, isAnonymous: true } },
      },
    })

    // A guest browser ID is not proof of a registered account's identity.
    const guestIds = events.flatMap(event => event.visitorId && !event.user && event.event !== GET_PRO_CLICK
      ? [event.visitorId] : [])
    const guests = guestIds.length ? await prisma.user.findMany({
      where: { id: { in: guestIds }, isAnonymous: true },
      select: { id: true, username: true, email: true, isAnonymous: true },
    }) : []
    const profiles = new Map(guests.map(guest => [guest.id, guest]))
    const entries = events.map(event => {
      const visitorId = event.event === GET_PRO_CLICK ? null : event.visitorId
      return { ...event, visitorId, user: event.user ?? (visitorId ? profiles.get(visitorId) : null) ?? null }
    })
    return NextResponse.json({ events: entries, page, pageSize, total, getPro, holiday }, {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch (error) {
    console.error('List paywall events error:', error)
    return NextResponse.json({ error: 'Could not load events' }, { status: 500 })
  }
}
