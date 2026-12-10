import { NextRequest, NextResponse } from 'next/server'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { getEffectiveMinutes, getSessionAttributionDate } from '@/lib/sessionStats'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const token = getTokenFromHeader(request.headers.get('authorization'))
  const user = token ? verifyToken(token) : null
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const start = new Date(request.nextUrl.searchParams.get('start') ?? '')
  const end = new Date(request.nextUrl.searchParams.get('end') ?? '')
  const hours = (end.getTime() - start.getTime()) / 3_600_000
  // Seven local calendar days can cross a daylight-saving transition.
  if (!Number.isFinite(hours) || hours <= 0 || hours > 7 * 24 + 2) {
    return NextResponse.json({ error: 'Invalid week range' }, { status: 400 })
  }

  try {
    const range = { gte: start, lt: end }
    const sessions = await prisma.pomodoroSession.findMany({
      where: {
        userId: user.userId,
        status: { in: ['COMPLETED', 'CANCELLED'] },
        OR: [
          { completedAt: range },
          { completedAt: null, endedAt: range },
          { completedAt: null, endedAt: null, startedAt: range },
        ],
      },
      select: {
        id: true, type: true, status: true, task: true, projectName: true,
        originalStartedAt: true, startedAt: true, endedAt: true, completedAt: true,
        duration: true, remainingSeconds: true, pausedAt: true,
      },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    })
    const recent = sessions.map(session => ({
      id: session.id, type: session.type, task: session.task, projectName: session.projectName,
      startedAt: (session.originalStartedAt ?? session.startedAt).toISOString(),
      attributedAt: getSessionAttributionDate(session).toISOString(),
      minutes: getEffectiveMinutes(session),
    })).filter(session => session.minutes > 0)
    return NextResponse.json(recent, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('Weekly session history error:', error)
    return NextResponse.json({ error: 'Unable to load session history' }, { status: 500 })
  }
}
