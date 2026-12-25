import type { PomodoroSession, Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { finishSession } from '@/lib/finishSession'
import { dismissResults, participating, settleDue, waitingStatuses } from '@/lib/friends/sessions'
import { isClientSessionId, overlapsRecorded, parseOfflineSession, type OfflineSession } from '@/lib/offlineSessions'
import { hasActiveProAccess } from '@/lib/pro'
import { notifyRankUp } from '@/lib/rankUpNotification'
import { noCache, timerAccount, timerSnapshot } from '@/lib/timerSnapshot'
import { flushTogglExports } from '@/lib/toggl'
import { SessionStatus, SessionType } from '@/types'

export const dynamic = 'force-dynamic'

const MAX_SESSIONS = 100
const OPEN = ['ACTIVE', 'PAUSED']

// POST /api/timer/sync - Takes over what the iOS app did without a connection: finished sessions, then
// the one still running. Everything is matched by ID, so the app may send the same report again.
export async function POST(request: NextRequest) {
  try {
    const user = await timerAccount(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: noCache })
    const body = await request.json().catch(() => null)
    if (!body || !Array.isArray(body.sessions) || body.sessions.length > MAX_SESSIONS) {
      return NextResponse.json({ error: 'INVALID_SESSIONS' }, { status: 400, headers: noCache })
    }

    const canTrack = hasActiveProAccess(user)
    const allowed = (session: OfflineSession | null): session is OfflineSession =>
      session !== null && (session.type !== SessionType.TIME_TRACKING || canTrack)
    // One impossible entry must not hold back the others for good.
    const finished = (body.sessions as unknown[]).map(item => parseOfflineSession(item)).filter(allowed)
      .filter(session => session.endedAt).sort((a, b) => a.endedAt!.getTime() - b.endedAt!.getTime())
    const current = body.current == null ? null : parseOfflineSession(body.current)

    await settleDue(user.id)
    let rankUp: NonNullable<Awaited<ReturnType<typeof finishSession>>>['progression']['rankUp'] = null
    for (const session of finished) {
      const result = await locked(user.id, tx => finish(tx, user.id, session))
      if (!result) continue
      rankUp = result.progression?.rankUp ?? rankUp
      try {
        await flushTogglExports(user.id, session.id)
      } catch {
        console.error('Toggl export deferred until the next timer stop')
      }
    }
    await notifyRankUp(user.id, rankUp)
    if (allowed(current) && !current.endedAt) await locked(user.id, tx => takeOver(tx, user.id, current))

    const fresh = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, include: { settings: true } })
    return NextResponse.json({
      ...await timerSnapshot(fresh),
      progression: { experience: fresh.experience, currentStreak: fresh.currentStreak, rankUp },
    }, { headers: noCache })
  } catch (error) {
    console.error('Offline timer sync error:', error)
    return NextResponse.json({ error: 'Server error' }, { status: 500, headers: noCache })
  }
}

// The same lock as every other timer change.
const locked = <T>(userId: string, work: (tx: Prisma.TransactionClient) => Promise<T>) => prisma.$transaction(async tx => {
  await tx.$queryRaw`SELECT 1::int AS lock_acquired FROM pg_advisory_xact_lock(hashtext(${userId}))`
  return work(tx)
})

async function create(tx: Prisma.TransactionClient, userId: string, session: OfflineSession) {
  // The project or task may have been deleted in the meantime; the time still counts.
  const project = session.workProjectId
    ? await tx.task.findFirst({ where: { id: session.workProjectId, userId, parentId: null }, select: { id: true, title: true } }) : null
  const task = project && session.taskRecordId
    ? await tx.task.findFirst({ where: { id: session.taskRecordId, userId, parentId: project.id }, select: { id: true, title: true } }) : null
  return tx.pomodoroSession.create({
    data: {
      id: session.id, userId, type: session.type, duration: session.duration, status: 'ACTIVE',
      task: task?.title ?? session.task, workProjectId: project?.id ?? null, projectName: project?.title ?? null, taskRecordId: task?.id ?? null,
      originalStartedAt: session.originalStartedAt, startedAt: session.startedAt, createdAt: session.originalStartedAt,
      remainingSeconds: session.remainingSeconds,
    },
  })
}

async function finish(tx: Prisma.TransactionClient, userId: string, session: OfflineSession) {
  const endedAt = session.endedAt!
  const existing = await tx.pomodoroSession.findUnique({ where: { id: session.id } })
  let row: PomodoroSession
  if (existing) {
    // Another client may already have finished it. Its result stands.
    if (existing.userId !== userId || !OPEN.includes(existing.status)) return null
    row = await tx.pomodoroSession.update({ where: { id: existing.id }, data: { startedAt: session.startedAt, remainingSeconds: session.remainingSeconds } })
  } else {
    if (!isClientSessionId(session.id)) return null
    const recorded = await tx.pomodoroSession.findMany({
      where: { userId, type: { in: ['WORK', 'TIME_TRACKING'] }, status: { in: ['COMPLETED', 'CANCELLED'] }, startedAt: { lt: endedAt }, endedAt: { gt: session.startedAt } },
      select: { startedAt: true, endedAt: true, duration: true },
    })
    if (overlapsRecorded(session, recorded)) return null
    row = await create(tx, userId, session)
  }

  if (session.status === 'CANCELLED') {
    const data = { status: SessionStatus.CANCELLED, endedAt, pausedAt: null, remainingSeconds: session.remainingSeconds }
    if (session.type === SessionType.TIME_TRACKING) return finishSession(tx, row, SessionStatus.CANCELLED, data, endedAt)
    return { session: await tx.pomodoroSession.update({ where: { id: row.id }, data }), progression: null }
  }
  const taskId = row.taskRecordId ?? row.workProjectId
  if (session.type === SessionType.WORK && taskId) {
    await tx.task.updateMany({ where: { id: taskId, userId }, data: { completedPomodoros: { increment: 1 } } })
  }
  return finishSession(tx, row, SessionStatus.COMPLETED, { status: SessionStatus.COMPLETED, completedAt: endedAt, endedAt }, endedAt)
}

async function takeOver(tx: Prisma.TransactionClient, userId: string, session: OfflineSession) {
  const existing = await tx.pomodoroSession.findUnique({ where: { id: session.id } })
  if (existing ? existing.userId !== userId || !OPEN.includes(existing.status) : !isClientSessionId(session.id)) return

  const others = await tx.pomodoroSession.findMany({ where: { userId, id: { not: session.id }, status: { in: OPEN } } })
  const mine = participating([userId])
  const pairs = await tx.focusSession.findMany({ where: mine, select: { status: true, expiresAt: true } })
  const isPaired = pairs.some(pair => pair.status === 'active' || (waitingStatuses.includes(pair.status) && pair.expiresAt > new Date()))
  const newer = others.find(other => (other.originalStartedAt ?? other.startedAt) > session.originalStartedAt)
  if (isPaired || newer) {
    // Something started later elsewhere. Keep the phone's time up to that moment.
    const end = Math.max(session.startedAt.getTime(), newer ? (newer.originalStartedAt ?? newer.startedAt).getTime() : Date.now())
    const remainingSeconds = session.status === 'PAUSED' ? session.remainingSeconds
      : Math.max(0, session.duration * 60 - Math.floor((end - session.startedAt.getTime()) / 1000))
    await finish(tx, userId, { ...session, status: 'CANCELLED', endedAt: new Date(end), remainingSeconds })
    return
  }

  if (pairs.some(pair => pair.status === 'pending')) await tx.focusSession.deleteMany({ where: { ...mine, status: 'pending' } })
  if (pairs.some(pair => pair.status === 'complete')) await dismissResults(tx, [userId])
  if (others.length) {
    await tx.pomodoroSession.updateMany({ where: { id: { in: others.map(other => other.id) } }, data: { status: 'CANCELLED', endedAt: new Date() } })
  }
  const row = existing ?? await create(tx, userId, session)
  await tx.pomodoroSession.update({
    where: { id: row.id },
    data: {
      status: session.status, startedAt: session.startedAt, remainingSeconds: session.remainingSeconds,
      pausedAt: session.status === 'PAUSED' ? existing?.pausedAt ?? new Date() : null,
    },
  })
}
