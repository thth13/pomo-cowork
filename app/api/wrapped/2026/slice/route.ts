import { NextRequest, NextResponse } from 'next/server'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { getEffectiveSessionMinutesSql, personalStatusSql, sessionStartRange, sessionStartSql } from '@/lib/sessionStatsSql'
import { buildYearSlice } from '@/lib/wrapped/slice'
import { personalStatuses } from '@/lib/timeEntries'

export const dynamic = 'force-dynamic'
const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
// Pad both ends for IANA offsets. The aggregator checks the exact local year.
const from = new Date('2025-12-31T00:00:00Z'), to = new Date('2027-01-02T00:00:00Z')
const focus = { status: { in: ['COMPLETED', 'CANCELLED'] }, type: { in: ['WORK', 'TIME_TRACKING'] } }
// The owner's own sessions also include time added by hand.
const personalFocus = { ...focus, status: { in: personalStatuses } }
const timing = {
  type: true, status: true, duration: true, remainingSeconds: true, startedAt: true, originalStartedAt: true,
  endedAt: true, completedAt: true, pausedAt: true,
}

// Titles follow the current project name, as in the time report.
async function withProjects<T extends { workProjectId: string | null; projectName: string | null; project: { id: string; workProjectId: string | null; name: string } | null }>(userId: string, sessions: T[]) {
  const workId = (session: T) => session.workProjectId ?? session.project?.workProjectId ?? null
  const ids = Array.from(new Set(sessions.map(workId).filter((id): id is string => !!id)))
  const records = ids.length ? await prisma.task.findMany({ where: { userId, id: { in: ids } }, select: { id: true, title: true } }) : []
  const titles = new Map(records.map(record => [record.id, record.title] as const))
  return sessions.map(session => {
    const id = workId(session), name = ((id && titles.get(id)) ?? session.projectName ?? session.project?.name ?? '').trim()
    const key = id ? 'work:' + id : session.project ? 'journal:' + session.project.id : 'name:' + name
    return { ...session, project: name ? { key, name } : null }
  })
}

// Accepted friends only, without anyone hidden in either direction.
async function friendHistories(userId: string) {
  const person = { select: { id: true, username: true, displayName: true } }
  const [links, blocks] = await Promise.all([
    prisma.focusFriend.findMany({
      where: { accepted: true, OR: [{ senderId: userId }, { recipientId: userId }] },
      select: { createdAt: true, sender: person, recipient: person },
    }),
    prisma.userBlock.findMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] } }),
  ])
  const hidden = new Set(blocks.map(block => block.blockerId === userId ? block.blockedId : block.blockerId))
  const friends = links.map(link => ({ since: link.createdAt, ...(link.sender.id === userId ? link.recipient : link.sender) }))
    .filter(friend => !hidden.has(friend.id))
  if (!friends.length) return []
  const sessions = await prisma.pomodoroSession.findMany({
    where: { userId: { in: friends.map(friend => friend.id) }, ...focus, startedAt: { gte: from, lt: to } },
    select: { userId: true, ...timing },
  })
  return friends.map(friend => ({
    name: friend.displayName || friend.username, since: friend.since, sessions: sessions.filter(session => session.userId === friend.id),
  }))
}

// Sessions where one other person was working for at least half of the time.
async function sharedSessions(userId: string) {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    WITH mine AS (
      SELECT "s"."id", "s"."startedAt" AS a, "s"."startedAt" + (${getEffectiveSessionMinutesSql('s')})::int * INTERVAL '1 minute' AS b
      FROM "pomodoro_sessions" "s"
      WHERE "s"."userId" = ${userId} AND "s"."type" IN ('WORK', 'TIME_TRACKING') AND "s"."status" IN (${personalStatusSql})
        AND "s"."startedAt" >= TIMESTAMP '2025-12-31' AND "s"."startedAt" < TIMESTAMP '2027-01-02'
    )
    SELECT mine.id FROM mine WHERE mine.b > mine.a AND EXISTS (
      SELECT 1 FROM "pomodoro_sessions" "o"
      WHERE "o"."status" IN ('COMPLETED', 'CANCELLED') AND "o"."type" IN ('WORK', 'TIME_TRACKING') AND "o"."userId" <> ${userId}
        AND "o"."startedAt" < mine.b AND "o"."startedAt" > mine.a - INTERVAL '6 hours'
        AND LEAST(mine.b, COALESCE("o"."completedAt", "o"."endedAt"), "o"."startedAt" + "o"."duration" * INTERVAL '1 minute')
          - GREATEST(mine.a, "o"."startedAt") >= (mine.b - mine.a) / 2
    )`
  return new Set(rows.map(row => row.id))
}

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
            AND "s"."type" IN ('WORK', 'TIME_TRACKING') AND "s"."status" IN (${personalStatusSql})
            AND ${sessionStartSql} >= (TIMESTAMP '2026-01-01' AT TIME ZONE ${timezone} AT TIME ZONE 'UTC')
            AND ${sessionStartSql} < (TIMESTAMP '2027-01-01' AT TIME ZONE ${timezone} AT TIME ZONE 'UTC')
            AND ${sessionStartSql} <= (NOW() AT TIME ZONE 'UTC')
            AND ${getEffectiveSessionMinutesSql('s')} > 0
        ) AS available`
      return json(result)
    }
    const [sessions, company] = await Promise.all([
      prisma.pomodoroSession.findMany({
        where: { userId, ...personalFocus, ...sessionStartRange({ gte: from, lt: to }) }, select: {
          id: true, ...timing, workProjectId: true, projectName: true, project: { select: { id: true, workProjectId: true, name: true } },
        },
      }).then(rows => withProjects(userId, rows)),
      // The rest of the story stands without this chapter.
      Promise.all([friendHistories(userId), sharedSessions(userId)]).catch(error => {
        console.error('2026 slice company:', error)
        return null
      }),
    ])
    return json({ slice: buildYearSlice(sessions, timezone, company?.[0] ?? [], company?.[1] ?? null) })
  } catch (error) {
    console.error('2026 slice:', error)
    return json({ error: 'Unable to load recap' }, 500)
  }
}
