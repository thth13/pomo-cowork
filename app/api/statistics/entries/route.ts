import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { settleDue } from '@/lib/friends/sessions'
import { requireProUser } from '@/lib/premiumRequest'
import { getEffectiveMinutes, getSessionAttributionDate, getSessionEnd } from '@/lib/sessionStats'
import { sessionStartRange } from '@/lib/sessionStatsSql'
import { finishedEntries, isExtended, TIME_ENTRY_LONG_PAGE_SIZE, TIME_ENTRY_PAGE_SIZE, type TimeEntryPage } from '@/lib/timeEntries'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const userId = await requireProUser(request)
    if (userId instanceof NextResponse) return userId

    const params = request.nextUrl.searchParams
    const page = Number(params.get('page') ?? 0)
    if (!Number.isInteger(page) || page < 0 || page > 100_000) return NextResponse.json({ error: 'Invalid page' }, { status: 400 })
    const size = params.get('size') === String(TIME_ENTRY_LONG_PAGE_SIZE) ? TIME_ENTRY_LONG_PAGE_SIZE : TIME_ENTRY_PAGE_SIZE
    const from = params.get('from'), until = params.get('until')
    const range = from || until ? { gte: new Date(from ?? ''), lt: new Date(until ?? '') } : null
    if (range && !(range.gte < range.lt)) return NextResponse.json({ error: 'Invalid date range' }, { status: 400 })

    await settleDue(userId)
    const where = { userId, ...finishedEntries, ...(range ? sessionStartRange(range) : {}) }
    const [total, sessions] = await Promise.all([
      prisma.pomodoroSession.count({ where }),
      prisma.pomodoroSession.findMany({
        where,
        include: { project: { select: { name: true, workProjectId: true } } },
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        skip: page * size,
        take: size,
      }),
    ])
    const ids = sessions.flatMap(session => [session.workProjectId ?? session.project?.workProjectId, session.taskRecordId])
      .filter((id): id is string => Boolean(id))
    const records = await prisma.task.findMany({ where: { userId, id: { in: ids } }, select: { id: true, title: true, color: true } })
    const byId = new Map(records.map(record => [record.id, record] as const))

    const result: TimeEntryPage = {
      total,
      entries: sessions.map(session => {
        const projectId = session.workProjectId ?? session.project?.workProjectId ?? null
        const project = projectId ? byId.get(projectId) : undefined
        return {
          id: session.id,
          type: session.type,
          start: getSessionAttributionDate(session).toISOString(),
          end: getSessionEnd(session)?.toISOString() ?? null,
          minutes: getEffectiveMinutes(session),
          recordedMinutes: session.recordedMinutes ?? getEffectiveMinutes(session),
          ranked: !isExtended(session.status),
          projectId,
          projectName: project?.title ?? session.projectName ?? session.project?.name ?? null,
          color: project?.color ?? null,
          taskId: session.taskRecordId,
          // Project-only timers store the project's title in the task field as well.
          taskName: session.taskRecordId ? byId.get(session.taskRecordId)?.title ?? session.task
            : session.task === session.projectName ? null : session.task.trim() || null,
        }
      }),
    }
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('Time entries error:', error)
    return NextResponse.json({ error: 'Unable to load time entries' }, { status: 500 })
  }
}
