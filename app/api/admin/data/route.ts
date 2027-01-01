import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { getAuthorizedAdmin } from '@/lib/adminRequest'
import { adminChatMessagesWhere } from '@/lib/adminChat'
import { isCalendarDate, kyivDate, shiftCalendarDate } from '@/lib/conversionPeriod'
import { getEffectiveMinutes } from '@/lib/sessionStats'

export const dynamic = 'force-dynamic'
const identity = { id: true, username: true, isAnonymous: true } as const
const pageSize = 50
const accountStatuses = ['guest', 'registered', 'existing', 'unavailable'] as const
type AccountStatus = typeof accountStatuses[number]

// Read-only POST keeps potentially long presence ID lists out of the URL.
export async function POST(request: NextRequest) {
  try {
    const admin = await getAuthorizedAdmin(request)
    if (admin instanceof NextResponse) return admin
    const body = await request.json().catch(() => null)
    if (!body || !['directory', 'online', 'chat', 'wall', 'habits', 'visitors', 'notes'].includes(body.kind) || !Number.isSafeInteger(body.page) || body.page < 1) {
      return NextResponse.json({ error: 'Invalid list or page.' }, { status: 400 })
    }
    if (body.kind === 'online' && (!Array.isArray(body.onlineIds) || body.onlineIds.length > 10000 || body.onlineIds.some((id: unknown) => typeof id !== 'string' || id.length > 128))) {
      return NextResponse.json({ error: 'Invalid presence list.' }, { status: 400 })
    }
    if (body.kind === 'directory' && !['registered', 'anonymous'].includes(body.userType)) {
      return NextResponse.json({ error: 'Invalid account filter.' }, { status: 400 })
    }
    const respond = (rows: unknown[], total: number, page: number) => NextResponse.json({ rows, total, page, pageSize }, { headers: { 'Cache-Control': 'private, no-store' } })
    const paging = (total: number) => {
      const page = Math.min(body.page, Math.max(1, Math.ceil(total / pageSize)))
      return { page, skip: (page - 1) * pageSize, take: pageSize }
    }
    if (body.kind === 'notes') {
      const result = await prisma.$transaction(async tx => {
        const [counts] = await tx.$queryRaw<{ total: bigint; totalNotes: bigint }[]>`
          SELECT count(*) AS total, coalesce(sum(jsonb_array_length(notes)), 0) AS "totalNotes"
          FROM workspace_notes
          WHERE notes <> '[]'::jsonb
        `
        const total = Number(counts.total)
        const { page, skip, take } = paging(total)
        const rows = await tx.$queryRaw<{ id: string; username: string; isAnonymous: boolean; notesCount: number }[]>`
          SELECT u.id, u.username, u."isAnonymous", jsonb_array_length(w.notes) AS "notesCount"
          FROM workspace_notes w
          JOIN users u ON u.id = w."userId"
          WHERE w.notes <> '[]'::jsonb
          ORDER BY "notesCount" DESC, u.username ASC, u.id ASC
          LIMIT ${take} OFFSET ${skip}
        `
        return { rows, total, totalNotes: Number(counts.totalNotes), page, pageSize }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })
      return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
    }
    if (body.kind === 'visitors') {
      if (body.referrer !== undefined && (typeof body.referrer !== 'string' || body.referrer.length > 500)) {
        return NextResponse.json({ error: 'Invalid referrer filter.' }, { status: 400 })
      }
      if (body.account !== undefined && !['', 'any', 'registered'].includes(body.account)) {
        return NextResponse.json({ error: 'Invalid account filter.' }, { status: 400 })
      }
      const today = kyivDate()
      const { start, end } = body
      const hasPeriod = start !== undefined || end !== undefined
      if (hasPeriod && (!isCalendarDate(start) || !isCalendarDate(end) || start > end || end > today)) {
        return NextResponse.json({ error: 'Choose a valid date range ending today or earlier.' }, { status: 400 })
      }
      // Read the saved, sanitized URL; missing historical details also count as unknown.
      const source = Prisma.sql`NULLIF(details->>'referrer', '')`
      const referrerFilter = body.referrer === '__none__' ? Prisma.sql`${source} IS NULL`
        : body.referrer === '__any__' ? Prisma.sql`${source} IS NOT NULL`
        : body.referrer ? Prisma.sql`${source} = ${body.referrer}` : Prisma.sql`TRUE`
      const accountFilter = body.account === 'any'
        ? Prisma.sql`EXISTS (SELECT 1 FROM visitor_identities vi WHERE vi.id = guest_visits.id AND vi.converted)`
        : body.account === 'registered'
          ? Prisma.sql`EXISTS (SELECT 1 FROM visitor_identities vi JOIN users u ON u.id = vi."userId"
              WHERE vi.id = guest_visits.id AND vi.converted AND NOT u."isAnonymous" AND u."createdAt" >= guest_visits."createdAt")`
          : Prisma.sql`TRUE`
      const visitorFilter = Prisma.sql`${referrerFilter} AND ${accountFilter}`
      // Resolve Kyiv midnights independently to handle DST transitions.
      const between = (from: string, through: string) => Prisma.sql`
        "createdAt" >= (${from}::date::timestamp AT TIME ZONE 'Europe/Kyiv' AT TIME ZONE 'UTC')
        AND "createdAt" < ((${through}::date + 1)::timestamp AT TIME ZONE 'Europe/Kyiv' AT TIME ZONE 'UTC')`
      const filter = hasPeriod ? Prisma.sql`${visitorFilter} AND ${between(start, end)}` : visitorFilter
      const chartEnd: string = hasPeriod ? end : today
      let chartStart = shiftCalendarDate(today, -29)
      if (hasPeriod) {
        // Skip the empty days before the first recorded visit.
        const { _min: first } = await prisma.guestVisit.aggregate({ _min: { createdAt: true } })
        const firstDay = first.createdAt ? kyivDate(first.createdAt) : chartEnd
        chartStart = start > firstDay ? start : firstDay < chartEnd ? firstDay : chartEnd
      }
      const days: string[] = []
      for (let day = chartStart; day <= chartEnd; day = shiftCalendarDate(day, 1)) days.push(day)
      const [pageCounts, osCounts, referrers, dailyCounts, statusCounts] = await Promise.all([
        prisma.$queryRaw<{ pagePath: string; visits: bigint }[]>`
          SELECT "pagePath", COUNT(*) AS visits
          FROM guest_visits WHERE ${filter}
          GROUP BY "pagePath" ORDER BY visits DESC, "pagePath" ASC`,
        prisma.$queryRaw<{ os: string; visits: bigint }[]>`
          SELECT COALESCE(NULLIF(details->>'os', ''), 'Unknown') AS os, COUNT(*) AS visits
          FROM guest_visits WHERE ${filter}
          GROUP BY os ORDER BY visits DESC, os ASC`,
        prisma.$queryRaw<{ referrer: string }[]>`SELECT DISTINCT ${source} AS referrer FROM guest_visits WHERE ${source} IS NOT NULL ORDER BY referrer`,
        prisma.$queryRaw<{ day: string; visits: bigint }[]>`
          SELECT to_char("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Kyiv', 'YYYY-MM-DD') AS day,
                 COUNT(*) AS visits
          FROM guest_visits
          WHERE ${visitorFilter} AND ${between(chartStart, chartEnd)}
          GROUP BY day`,
        // Same status rules as the account of each row below.
        prisma.$queryRaw<{ status: AccountStatus; visits: bigint }[]>`
          SELECT CASE WHEN u.id IS NULL THEN 'unavailable'
                      WHEN u."createdAt" < v."createdAt" THEN 'existing'
                      WHEN u."isAnonymous" THEN 'guest'
                      ELSE 'registered' END AS status,
                 COUNT(*) AS visits
          FROM (SELECT id, "createdAt" FROM guest_visits WHERE ${filter}) v
          JOIN visitor_identities vi ON vi.id = v.id AND vi.converted
          LEFT JOIN users u ON u.id = vi."userId"
          GROUP BY status`,
      ])
      const visitsByStatus = new Map(statusCounts.map(row => [row.status, Number(row.visits)]))
      const accountCounts = accountStatuses.map(status => ({ status, visits: visitsByStatus.get(status) ?? 0 }))
      const visitsByDay = new Map(dailyCounts.map(row => [row.day, Number(row.visits)]))
      const dailyVisits = days.map(day => ({ day, visits: visitsByDay.get(day) ?? 0 }))
      const landingPages = pageCounts.map(row => ({ pagePath: row.pagePath, visits: Number(row.visits) }))
      const operatingSystems = osCounts.map(row => ({ os: row.os, visits: Number(row.visits) }))
      const total = landingPages.reduce((sum, row) => sum + row.visits, 0)
      const { page, skip, take } = paging(total)
      const visits = await prisma.$queryRaw<{ id: string; createdAt: Date }[]>`SELECT id, "ipAddress", "countryCode", "pagePath", "createdAt", details
        FROM guest_visits WHERE ${filter} ORDER BY "createdAt" DESC, id DESC LIMIT ${take} OFFSET ${skip}`
      const identities = await prisma.visitorIdentity.findMany({
        where: { id: { in: visits.map(visit => visit.id) }, converted: true },
        select: { id: true, user: { select: { ...identity, createdAt: true } } },
      })
      const accounts = new Map(identities.map(({ id, user }) => [id, user]))
      const rows = visits.map(visit => {
        const user = accounts.get(visit.id)
        if (user === undefined) return { ...visit, account: null }
        if (!user) return { ...visit, account: { status: 'unavailable', user: null } }
        const { createdAt, ...profile } = user
        // An account older than the visit was signed in to, not created by this visitor.
        const status = createdAt < visit.createdAt ? 'existing' : user.isAnonymous ? 'guest' : 'registered'
        return { ...visit, account: { status, user: profile } }
      })
      return NextResponse.json({ rows, total, page, pageSize, dailyVisits, accountCounts, landingPages, operatingSystems, referrers: referrers.map(row => row.referrer) }, { headers: { 'Cache-Control': 'private, no-store' } })
    }
    if (body.kind === 'directory' || body.kind === 'online') {
      const where: Prisma.UserWhereInput = body.kind === 'online' ? { id: { in: body.onlineIds } } : { isAnonymous: body.userType === 'anonymous' }
      const total = await prisma.user.count({ where })
      const { page, skip, take } = paging(total)
      if (body.kind === 'online' && body.compact === true) {
        const rows = await prisma.user.findMany({
          where, skip, take, orderBy: [{ username: 'asc' }, { id: 'asc' }], select: identity,
        })
        return respond(rows, total, page)
      }
      const users = await prisma.user.findMany({
        where, skip, take, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          ...identity, countryCode: true, createdAt: true, lastSeenAt: true, referrer: true,
          sessions: {
            where: { status: { in: ['COMPLETED', 'CANCELLED'] }, type: { in: ['WORK', 'TIME_TRACKING'] } },
            select: { startedAt: true, endedAt: true, completedAt: true, duration: true, remainingSeconds: true, pausedAt: true, type: true, status: true },
          },
        },
      })
      return respond(users.map(({ sessions, ...user }) => ({ ...user,
        totalMinutes: sessions.reduce((sum, session) => sum + getEffectiveMinutes(session), 0),
        totalPomodoros: sessions.filter(session => session.type === 'WORK').length, sessionsCount: sessions.length,
      })), total, page)
    }
    if (body.kind === 'chat') {
      const where = adminChatMessagesWhere(admin.id)
      const { rows, total, page } = await prisma.$transaction(async tx => {
        const total = await tx.chatMessage.count({ where })
        const { page, skip, take } = paging(total)
        const rows = await tx.chatMessage.findMany({
          where, skip, take, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { id: true, username: true, text: true, room: { select: { name: true } }, createdAt: true },
        })
        return { rows, total, page }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })
      return respond(rows, total, page)
    }
    if (body.kind === 'wall') {
      const total = await prisma.userWallMessage.count()
      const { page, skip, take } = paging(total)
      const rows = await prisma.userWallMessage.findMany({ skip, take, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true, message: true, createdAt: true, author: { select: identity }, profileUser: { select: identity } },
      })
      return respond(rows, total, page)
    }
    const total = await prisma.habit.count()
    const { page, skip, take } = paging(total)
    const rows = await prisma.habit.findMany({ skip, take, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, title: true, startDate: true, archived: true, createdAt: true, user: { select: identity }, _count: { select: { completions: true } } },
    })
    return respond(rows, total, page)
  } catch (error) {
    console.error('Admin list failed:', error)
    return NextResponse.json({ error: 'Could not load this list. Please retry.' }, { status: 500 })
  }
}
