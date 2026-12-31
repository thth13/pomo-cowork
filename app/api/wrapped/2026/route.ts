import { NextRequest, NextResponse } from 'next/server'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { getEffectiveSessionMinutesSql, sessionStartRange, sessionStartSql } from '@/lib/sessionStatsSql'
import { buildYearReport } from '@/lib/wrapped/year'

export const dynamic = 'force-dynamic'
const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })

export async function GET(request: NextRequest) {
  const token = getTokenFromHeader(request.headers.get('authorization'))
  const userId = token && verifyToken(token)?.userId
  if (!userId) return json({ error: 'Unauthorized' }, 401)
  const timezone = request.nextUrl.searchParams.get('timezone') || 'UTC'
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }) }
  catch { return json({ error: 'Invalid timezone' }, 400) }

  try {
    // The background invitation should never pull a full year of sessions.
    if (request.nextUrl.searchParams.has('check')) {
      const [result] = await prisma.$queryRaw<{ available: boolean }[]>`
        SELECT EXISTS (
          SELECT 1 FROM "pomodoro_sessions" "s"
          WHERE "s"."userId" = ${userId}
            AND "s"."type" IN ('WORK', 'TIME_TRACKING') AND "s"."status" IN ('COMPLETED', 'CANCELLED')
            AND ${sessionStartSql} >= (TIMESTAMP '2026-01-01' AT TIME ZONE ${timezone} AT TIME ZONE 'UTC')
            AND ${sessionStartSql} < (TIMESTAMP '2027-01-01' AT TIME ZONE ${timezone} AT TIME ZONE 'UTC')
            AND ${sessionStartSql} <= (NOW() AT TIME ZONE 'UTC')
            AND ${getEffectiveSessionMinutesSql('s')} > 0
        ) AS available`
      return json(result)
    }
    // Pad both ends for IANA offsets. The aggregator checks the exact local year.
    const sessions = await prisma.pomodoroSession.findMany({
      where: {
        userId, status: { in: ['COMPLETED', 'CANCELLED'] }, type: { in: ['WORK', 'TIME_TRACKING'] },
        ...sessionStartRange({ gte: new Date('2025-12-31T00:00:00Z'), lt: new Date('2027-01-02T00:00:00Z') }),
      },
      select: {
        type: true, status: true, duration: true, remainingSeconds: true, startedAt: true, originalStartedAt: true,
        endedAt: true, completedAt: true, pausedAt: true,
      },
    })
    const report = buildYearReport(sessions, timezone)
    return json({ report })
  } catch (error) {
    console.error('2026 Wrapped:', error)
    return json({ error: 'Unable to load recap' }, 500)
  }
}
