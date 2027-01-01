import { NextRequest, NextResponse } from 'next/server'
import { authorizeAdmin } from '@/lib/adminRequest'
import { prisma } from '@/lib/db'
import { focusedMs } from '@/lib/groups/schedule'
import { planOf, progressOf } from '@/lib/groups/settle'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }

export async function GET(request: NextRequest) {
  try {
    const denied = await authorizeAdmin(request)
    if (denied) return denied
    const requested = Number(request.nextUrl.searchParams.get('page') ?? 1)
    if (!Number.isSafeInteger(requested) || requested < 1) return NextResponse.json({ error: 'Invalid page.' }, { status: 400, headers })
    const now = new Date()
    // Pomo plans sessions around the clock, so the ones nobody came to are left out.
    const where = { startsAt: { lte: now }, members: { some: { round: { gt: 0 } } } }
    const total = await prisma.groupSession.count({ where })
    const pageSize = 20
    const page = Math.min(requested, Math.max(1, Math.ceil(total / pageSize)))
    const sessions = await prisma.groupSession.findMany({
      where, orderBy: [{ startsAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize,
      include: {
        room: { select: { name: true } },
        members: {
          orderBy: [{ enteredAt: { sort: 'asc', nulls: 'last' } }, { joinedAt: 'asc' }],
          include: { user: { select: { id: true, username: true, displayName: true, isAnonymous: true } } },
        },
      },
    })
    const rows = sessions.map(session => ({
      id: session.id, title: session.title, official: session.id.startsWith('pomo-'), room: session.room?.name ?? null,
      startsAt: session.startsAt, endsAt: session.endsAt, running: session.endsAt > now,
      people: session.members.map(member => ({
        user: member.user, host: member.userId === session.hostId, came: member.round > 0,
        enteredAt: member.enteredAt, leftAt: member.leftAt,
        minutes: Math.floor(focusedMs(planOf(session), progressOf(member), +now) / 60_000),
      })),
    }))
    return NextResponse.json({ rows, total, page, pageSize }, { headers })
  } catch (error) {
    console.error('Admin group sessions failed:', error)
    return NextResponse.json({ error: 'Could not load group sessions. Please retry.' }, { status: 500, headers })
  }
}
