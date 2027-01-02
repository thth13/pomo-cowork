import { settleDue } from '@/lib/friends/sessions'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getTokenFromHeader } from '@/lib/auth'
import { resolveExistingOrAnonymousUserId } from '@/lib/anonymousServer'
import { zonedDate } from '@/lib/calendar'
import { currentFocusStreak } from '@/lib/statistics'
import { getEffectiveSessionMinutesSql, personalStatusSql, sessionStartSql } from '@/lib/sessionStatsSql'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const token = getTokenFromHeader(request.headers.get('authorization'))
  let timezone: string
  try {
    timezone = new Intl.DateTimeFormat('en', { timeZone: params.get('timezone') || 'UTC' }).resolvedOptions().timeZone
  } catch {
    return NextResponse.json({ error: 'Invalid timezone' }, { status: 400, headers })
  }

  try {
    const userId = await resolveExistingOrAnonymousUserId(prisma, token, token ? null : params.get('anonymousId'))
    if (!userId && token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
    const now = new Date()
    const today = zonedDate(now, timezone)
    if (!userId) return NextResponse.json({ today, minutes: 0, streak: 0, best: 0, added: 0 }, { headers })
    await settleDue(userId)

    // Mirror the dashboard's start-date attribution, including stopped focus sessions.
    const sessionId = params.get('sessionId')
    const days = await prisma.$queryRaw<{ day: string; minutes: number; added: number }[]>`
      WITH focus AS (
        SELECT s.id, s.status, s.type,
          ${sessionStartSql} AS stamp,
          ${getEffectiveSessionMinutesSql('s')} AS minutes
        FROM pomodoro_sessions s
        WHERE s."userId" = ${userId}
          AND s.status IN (${personalStatusSql})
          AND s.type IN ('WORK', 'TIME_TRACKING')
      )
      SELECT to_char(stamp AT TIME ZONE 'UTC' AT TIME ZONE ${timezone}, 'YYYY-MM-DD') AS day,
        SUM(minutes)::integer AS minutes,
        COALESCE(SUM(minutes) FILTER (WHERE id = ${sessionId} AND (status IN ('COMPLETED', 'COMPLETED_EXTENDED') OR type = 'TIME_TRACKING')), 0)::integer AS added
      FROM focus
      WHERE minutes > 0 AND stamp <= ${now}
      GROUP BY 1
    `
    const daily = new Map(days.map(day => [day.day, day] as const))
    const current = daily.get(today)
    const streak = currentFocusStreak(daily, today)
    const best = days.reduce((max, day) => day.day < today ? Math.max(max, day.minutes) : max, 0)
    return NextResponse.json({ today, minutes: current?.minutes ?? 0, streak, best, added: current?.added ?? 0 }, { headers })
  } catch (error) {
    console.error('Unable to load timer stats', error)
    return NextResponse.json({ error: 'Unable to load timer stats' }, { status: 500, headers })
  }
}
