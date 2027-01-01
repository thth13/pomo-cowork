import type { FocusSession, Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { finishSession } from '@/lib/finishSession'
import { settleGroups } from '@/lib/groups/settle'
import { getUtcDayStart } from '@/lib/ranks'
import { flushTogglExports } from '@/lib/toggl'
import { SessionStatus } from '@/types'
import type { Plan } from './types'

type Tx = Prisma.TransactionClient
export class Conflict extends Error {}

// Readiness belongs to this room. Both confirmations atomically become 'active'.
export const waitingStatuses = ['waiting', 'sender_ready', 'recipient_ready']
export const openRequests = ['pending', ...waitingStatuses]
export const occupied = (now: Date) => ({
  OR: [{ status: 'active' }, { status: { in: waitingStatuses }, expiresAt: { gt: now } }],
})

export const between = (a: string, b: string) => ({
  OR: [{ senderId: a, recipientId: b }, { senderId: b, recipientId: a }],
})
export const participating = (ids: string[]) => ({
  OR: [{ senderId: { in: ids }, senderDone: false }, { recipientId: { in: ids }, recipientDone: false }],
})
export const personalTimers = (ids: string[]) => ({
  userId: { in: ids }, status: { in: ['ACTIVE', 'PAUSED'] },
})
export function validPlan(plan: Plan) {
  return plan && Number.isInteger(plan.minutes) && plan.minutes >= 1 && plan.minutes <= 180 &&
    Number.isInteger(plan.breaks) && plan.breaks >= 0 && plan.breaks <= 8 &&
    Number.isInteger(plan.rest) && plan.rest >= 1 && plan.rest <= 60
}

// Same lock as /api/sessions. Always acquire both in the same order, then re-read.
export async function lockTimers(tx: Tx, a: string, b: string) {
  for (const id of [a, b].sort()) {
    await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(hashtext(${id}))`
  }
}

export async function dismissResults(tx: Tx, ids: string[]) {
  await tx.focusSession.updateMany({ where: { senderId: { in: ids }, senderDone: false, status: 'complete' }, data: { senderDone: true } })
  await tx.focusSession.updateMany({ where: { recipientId: { in: ids }, recipientDone: false, status: 'complete' }, data: { recipientDone: true } })
}

export async function taskFor(tx: Tx, userId: string, id?: string | null) {
  if (id == null) return null
  if (typeof id !== 'string' || !id || id.length > 150) throw new Conflict()
  return tx.task.findFirst({
    where: { id, userId, completed: false, OR: [{ parentId: null }, { parent: { userId, completed: false } }] },
    select: { id: true, title: true, parent: { select: { id: true, title: true } } },
  })
}

async function recordWork(tx: Tx, pair: FocusSession, userId: string, end: Date, completed: boolean) {
  const sender = pair.senderId === userId
  const taskId = sender ? pair.senderTask : pair.recipientTask
  const joined = !sender && pair.joinId ? await tx.pomodoroSession.findFirst({
    where: { id: pair.joinId, userId, status: 'PAIRED' },
  }) : null
  const start = joined?.startedAt ?? pair.phaseStart
  const seconds = Math.max(0, Math.round((+end - +start) / 1000))
  if (!seconds && !joined) return
  // A task can be checked off while its timer is still running.
  const task = taskId ? await tx.task.findFirst({
    where: { id: taskId, userId },
    select: { id: true, title: true, parent: { select: { id: true, title: true } } },
  }) : null
  const project = task?.parent ?? task
  const selection = {
    task: task?.title ?? 'Focus', projectName: project?.title ?? null,
    workProjectId: project?.id ?? null, taskRecordId: task?.parent ? task.id : null,
  }
  // Joining keeps the original work row, including time already spent in the room.
  const session = joined ?? await tx.pomodoroSession.create({
    data: {
      userId, type: 'WORK', ...selection, status: 'PAIRED',
      duration: Math.max(1, completed ? Math.round(seconds / 60) : Math.ceil(seconds / 60)),
      startedAt: start, originalStartedAt: start,
    },
  })
  const changes = joined && taskId !== (joined.taskRecordId ?? joined.workProjectId) ? selection : {}
  // A partial interval is a stopped tracker, not a completed pomodoro.
  const status = completed ? SessionStatus.COMPLETED : SessionStatus.CANCELLED
  const result = await finishSession(tx, session, status, {
    ...changes, status, endedAt: end,
    ...(!completed ? { type: 'TIME_TRACKING', remainingSeconds: Math.max(0, session.duration * 60 - seconds) } : {}),
  }, end)
  if (completed && task) await tx.task.updateMany({
    where: { userId, id: task.id }, data: { completedPomodoros: { increment: 1 } },
  })
  const rank = result?.progression.rankUp
  if (rank?.shouldNotify) await tx.notification.create({
    data: {
      userId, type: 'RANK_UP', title: `New rank: ${rank.rankName}`,
      message: `Congratulations! You reached ${rank.rankName} with ${rank.experience.toLocaleString('en-US')} XP.`,
    },
  })
}

async function creditTogether(tx: Tx, pair: FocusSession, end: Date) {
  const friend = await tx.focusFriend.findFirst({
    where: { ...between(pair.senderId, pair.recipientId), accepted: true }, select: { id: true },
  })
  // Split at UTC midnight so crossing Monday does not move the whole phase into next week.
  let cursor = +pair.phaseStart
  while (cursor < +end) {
    const day = getUtcDayStart(new Date(cursor))
    const until = Math.min(+end, +day + 86400000)
    const seconds = Math.floor((until - cursor) / 1000)
    if (seconds) {
      if (friend) await tx.focusDay.upsert({
        where: { friendId_day: { friendId: friend.id, day } },
        create: { friendId: friend.id, day, seconds },
        update: { seconds: { increment: seconds } },
      })
      pair.focusedSeconds += seconds
    }
    cursor = until
  }
}

// A phase can be settled by either participant, even after both tabs slept.
// Once one member leaves, the other keeps the current private countdown.
export async function advance(tx: Tx, pair: FocusSession, now: Date, command?: 'skip' | 'leave', actor?: string) {
  while (pair.status === 'active' && (+pair.phaseEnd <= +now || command)) {
    const natural = +pair.phaseEnd <= +now
    const end = natural ? pair.phaseEnd : now
    const leaving = !natural && command === 'leave'
    const alone = pair.senderDone || pair.recipientDone
    if (pair.phase === 'focus') {
      if (!alone) await creditTogether(tx, pair, end)
      if (!pair.senderDone && (!leaving || actor === pair.senderId)) await recordWork(tx, pair, pair.senderId, end, natural)
      if (!pair.recipientDone && (!leaving || actor === pair.recipientId)) await recordWork(tx, pair, pair.recipientId, end, natural)
    }
    if (leaving) {
      if (actor === pair.senderId) pair.senderDone = true
      else pair.recipientDone = true
      if (alone) pair.status = 'complete'
      break
    }
    if (alone || (pair.phase === 'focus' && pair.phaseIndex > pair.breaks)) {
      pair.phaseEnd = end
      pair.status = 'complete'
      break
    }
    pair.phaseStart = end
    if (pair.phase === 'focus') {
      pair.phase = 'break'
      pair.phaseEnd = new Date(+end + pair.rest * 60000)
    } else {
      pair.phase = 'focus'
      pair.phaseIndex++
      pair.phaseEnd = new Date(+end + pair.minutes * 60000)
    }
    if (!natural || command === 'skip') command = undefined
  }
  const { status, phase, phaseIndex, phaseStart, phaseEnd, senderDone, recipientDone, focusedSeconds } = pair
  return tx.focusSession.update({
    where: { id: pair.id }, data: { status, phase, phaseIndex, phaseStart, phaseEnd, senderDone, recipientDone, focusedSeconds },
  })
}

export async function settleDue(userId: string) {
  await settleGroups(userId)
  const due = await prisma.focusSession.findFirst({
    where: { ...participating([userId]), status: 'active', phaseEnd: { lte: new Date() } },
    select: { id: true, senderId: true, recipientId: true },
  })
  if (!due) return
  const settled = await prisma.$transaction(async tx => {
    await lockTimers(tx, due.senderId, due.recipientId)
    const current = await tx.focusSession.findUnique({ where: { id: due.id } })
    if (!current || current.status !== 'active' || +current.phaseEnd > Date.now()) return false
    await advance(tx, current, new Date())
    return true
  }, { timeout: 30000 })
  if (settled) await Promise.allSettled([flushTogglExports(due.senderId), flushTogglExports(due.recipientId)])
}
