import { settleDue } from '@/lib/friends/sessions'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { premiumRequestUserId } from '@/lib/premiumRequest'
import { hasActiveProAccess } from '@/lib/pro'
import { buildStatistics } from '@/lib/statistics'
import { validCalendarDate, zonedDate } from '@/lib/calendar'
import { personalStatuses } from '@/lib/timeEntries'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const userId = await premiumRequestUserId(request)
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const params = request.nextUrl.searchParams
  const timezone = params.get('timezone') || 'UTC'
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }).format() }
  catch { return NextResponse.json({ error: 'Invalid timezone' }, { status: 400 }) }

  try {
    const now = new Date()
    const from = params.get('from'), to = params.get('to')
    if (from !== null || to !== null) {
      if (!from || !to || !validCalendarDate(from) || !validCalendarDate(to) || from > to || to > zonedDate(now, timezone)) {
        return NextResponse.json({ error: 'Invalid date range' }, { status: 400 })
      }
    }
    await settleDue(userId)
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { experience: true, isPro: true, proExpiresAt: true } })
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const access = hasActiveProAccess(user) ? 'pro' : 'basic'
    if (from && access !== 'pro') return NextResponse.json({ error: 'Pro access required' }, { status: 403 })
    const sessions = await prisma.pomodoroSession.findMany({
        where: { userId, status: { in: personalStatuses }, type: { in: ['WORK', 'TIME_TRACKING', 'SHORT_BREAK', 'LONG_BREAK'] } },
        select: { id: true, type: true, status: true, task: true, projectName: true, workProjectId: true, duration: true, originalStartedAt: true, startedAt: true, endedAt: true, completedAt: true, pausedAt: true, remainingSeconds: true },
        orderBy: { startedAt: 'asc' },
    })
    const headers = { 'Cache-Control': 'private, no-store' }
    if (from && to) {
      const overview = buildStatistics(sessions, user.experience, timezone, now, 'pro', { from, to })
      return NextResponse.json(overview, { headers })
    }
    const projects = await prisma.task.findMany({ where: { userId, parentId: null }, select: { id: true, title: true } })
    const titles = new Map(projects.map(project => [project.id, project.title]))
    const statistics = buildStatistics(sessions.map(session => ({ ...session, projectName: session.workProjectId ? titles.get(session.workProjectId) ?? session.projectName : session.projectName })), user.experience, timezone, now, access)
    return NextResponse.json(statistics, { headers })
  } catch (error) {
    console.error('Statistics dashboard error:', error)
    return NextResponse.json({ error: 'Unable to load statistics' }, { status: 500 })
  }
}
