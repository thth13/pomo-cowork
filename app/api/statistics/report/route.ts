import { settleDue } from '@/lib/friends/sessions'
import { NextRequest, NextResponse } from 'next/server'
import { premiumRequestUserId } from '@/lib/premiumRequest'
import { shiftDate, weekStart, zonedDate } from '@/lib/calendar'
import { prisma } from '@/lib/db'
import { hasActiveProAccess } from '@/lib/proAccess'
import { getEffectiveMinutes, getSessionAttributionDate } from '@/lib/sessionStats'
import type { TimeReportEntry } from '@/lib/timeReport'

export const dynamic = 'force-dynamic'

function isCurrentReportWeek(from: Date, until: Date, timezone: string) {
  const monday = weekStart(zonedDate(new Date(), timezone))
  // Match the first instant of each local Monday, even across DST changes.
  const startsDay = (instant: Date, day: string) =>
    zonedDate(instant, timezone) === day && zonedDate(new Date(instant.getTime() - 1), timezone) !== day
  return startsDay(from, monday) && startsDay(until, shiftDate(monday, 7))
}

export async function GET(request: NextRequest) {
  const userId = await premiumRequestUserId(request)
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const from = new Date(request.nextUrl.searchParams.get('from') ?? '')
  const until = new Date(request.nextUrl.searchParams.get('until') ?? '')
  if (!(from < until)) return NextResponse.json({ error: 'Invalid date range' }, { status: 400 })

  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { isPro: true, proExpiresAt: true } })
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!hasActiveProAccess(user)) {
      const timezone = request.nextUrl.searchParams.get('timezone') ?? 'UTC'
      try {
        if (!isCurrentReportWeek(from, until, timezone)) return NextResponse.json({ error: 'Pro access required' }, { status: 403 })
      } catch (error) {
        if (error instanceof RangeError) return NextResponse.json({ error: 'Invalid timezone' }, { status: 400 })
        throw error
      }
    }
    await settleDue(userId)
    const range = { gte: from, lt: until }
    const sessions = await prisma.pomodoroSession.findMany({
      where: {
        userId, type: { in: ['WORK', 'TIME_TRACKING'] }, status: { in: ['COMPLETED', 'CANCELLED'] },
        OR: [
          { completedAt: range }, { completedAt: null, endedAt: range },
          { completedAt: null, endedAt: null, startedAt: range },
        ],
      },
      select: {
        workProjectId: true, projectName: true, taskRecordId: true, task: true,
        project: { select: { id: true, workProjectId: true, name: true } },
        type: true, status: true, startedAt: true, endedAt: true, completedAt: true,
        duration: true, remainingSeconds: true, pausedAt: true,
      },
      orderBy: { startedAt: 'desc' },
    })
    const ids = new Set<string>()
    for (const session of sessions) {
      const workId = session.workProjectId ?? session.project?.workProjectId
      if (workId) ids.add(workId)
      if (session.taskRecordId) ids.add(session.taskRecordId)
    }
    const records = await prisma.task.findMany({
      where: { userId, id: { in: Array.from(ids) } }, select: { id: true, title: true, color: true },
    })
    const byId = new Map(records.map(record => [record.id, record] as const))
    const entries: TimeReportEntry[] = []
    for (const session of sessions) {
      const minutes = getEffectiveMinutes(session)
      if (!minutes) continue
      const workId = session.workProjectId ?? session.project?.workProjectId
      const project = workId ? byId.get(workId) : undefined
      const projectName = project?.title ?? session.projectName ?? session.project?.name ?? null
      const projectKey = workId ? 'work:' + workId : session.project ? 'journal:' + session.project.id
        : projectName ? 'name:' + projectName : 'unassigned'
      // Project-only timers store the project's title in the task field as well.
      const taskName = session.taskRecordId ? byId.get(session.taskRecordId)?.title ?? session.task
        : session.task === session.projectName ? null : session.task.trim() || null
      entries.push({
        at: getSessionAttributionDate(session).toISOString(), minutes, projectKey, projectName,
        color: project?.color ?? null, taskName,
        taskKey: session.taskRecordId ? 'task:' + session.taskRecordId : taskName ? 'name:' + taskName : 'unassigned',
      })
    }
    return NextResponse.json(entries, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('Time report error:', error)
    return NextResponse.json({ error: 'Unable to load time report' }, { status: 500 })
  }
}
