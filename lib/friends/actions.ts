import type { Prisma } from '@prisma/client'
import { ACTIVITY_EXCLUDED_USERNAME } from '@/lib/workspaceActivity'
import { finishSession } from '@/lib/finishSession'
import { SessionStatus } from '@/types'
import { prisma } from '@/lib/db'
import { advance, between, Conflict, dismissResults, lockTimers, openRequests, waitingStatuses, participating, personalTimers, taskFor, validPlan } from './sessions'
import { runningGroups } from '@/lib/groups/settle'
import { flushTogglExports } from '@/lib/toggl'
import type { Action } from './types'

type Tx = Prisma.TransactionClient
const idValid = (id: string) => typeof id === 'string' && id.length > 0 && id.length <= 150

export async function joinableTimer(tx: Tx, userId: string, id: string) {
  if (!idValid(id)) throw new Conflict()
  const session = await tx.pomodoroSession.findFirst({
    where: {
      id, userId, type: { in: ['WORK', 'TIME_TRACKING'] }, status: 'ACTIVE',
      OR: [{ roomId: null }, { room: { privacy: 'PUBLIC' } }],
      user: { NOT: { settings: { offline: true } } },
    },
  })
  if (!session || (session.type === 'WORK' && session.duration > 180) || +session.startedAt > Date.now()) throw new Conflict()
  const end = new Date(+session.startedAt + session.duration * 60000)
  if (+end <= Date.now()) throw new Conflict()
  return { session, end, tracker: session.type === 'TIME_TRACKING' }
}

async function friendAction(tx: Tx, userId: string, body: Extract<Action, { friendId: string }>) {
  const { friendId, action } = body
  if (!idValid(friendId) || userId === friendId) throw new Conflict()
  await lockTimers(tx, userId, friendId)
  const friend = await tx.user.findFirst({
    where: { id: friendId, isAnonymous: false }, select: { settings: { select: { offline: true } } },
  })
  if (!friend) throw new Conflict()
  const link = await tx.focusFriend.findFirst({ where: between(userId, friendId) })
  async function notify(message: string) {
    const { username } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { username: true } })
    await tx.notification.create({ data: { userId: friendId, type: 'FOCUS_FRIEND', title: username, message } })
  }
  if (action === 'request' && !link) {
    if (await tx.userBlock.findFirst({ where: { OR: [
      { blockerId: userId, blockedId: friendId }, { blockerId: friendId, blockedId: userId },
    ] } })) throw new Conflict()
    await tx.focusFriend.create({ data: { senderId: userId, recipientId: friendId } })
    return notify('Sent you a friend request.')
  }
  if (!link) throw new Conflict()
  const sender = link.senderId === userId
  const where = { id: link.id }
  if (!link.accepted) {
    if (action === 'accept' && !sender) {
      await tx.focusFriend.update({ where, data: { accepted: true } })
      return notify('Accepted your friend request.')
    }
    if ((action === 'cancel' && sender) || (action === 'decline' && !sender)) {
      await tx.focusFriend.delete({ where })
      return
    }
    throw new Conflict()
  }
  if (action === 'remove') {
    const pair = between(userId, friendId)
    const active = await tx.focusSession.findFirst({ where: { ...pair, status: 'active' } })
    if (active && (await advance(tx, active, new Date())).status === 'active') throw new Conflict()
    await tx.focusSession.deleteMany({ where: pair })
    await tx.focusFriend.delete({ where })
    return
  }
  if (action !== 'invite' && action !== 'join') throw new Conflict()
  const ids = [userId, friendId]
  const now = new Date()
  if (friend.settings?.offline || await tx.focusSession.findFirst({
    where: { ...participating(ids), AND: { OR: [{ status: 'active' }, { status: { in: openRequests }, expiresAt: { gt: now } }] } },
  })) throw new Conflict()
  await tx.focusSession.deleteMany({ where: {
    ...participating(ids), status: { in: openRequests }, expiresAt: { lte: now },
  } })
  if ((await runningGroups(tx, ids, +now)).length) throw new Conflict()
  const join = action === 'join' ? await joinableTimer(tx, friendId, body.sessionId) : null
  if (await tx.pomodoroSession.findFirst({ where: personalTimers(join ? [userId] : ids) })) throw new Conflict()
  if (join?.tracker) throw new Conflict()
  const plan = action === 'invite' ? body.plan : { minutes: join!.session.duration, breaks: 0, rest: 5 }
  if (!plan || !validPlan(plan)) throw new Conflict()
  const task = await taskFor(tx, userId, body.taskId)
  const expiresAt = new Date(Math.min(+now + 300000, join?.end.getTime() ?? Infinity))
  await tx.focusSession.create({ data: {
    senderId: userId, recipientId: friendId, minutes: plan.minutes, breaks: plan.breaks, rest: plan.rest,
    senderTask: task?.id, joinId: join?.session.id, expiresAt, phaseStart: now, phaseEnd: join?.end ?? expiresAt,
  } })
  return notify(join ? 'Asked to join your timer.' : 'Invited you to focus together.')
}

async function recordSessionStart(tx: Tx, pair: { id: string; senderId: string; recipientId: string }, start: Date) {
  await tx.$executeRaw`
    INSERT INTO focus_friends_activity (id, "userId", "partnerId", "createdAt")
    SELECT ${pair.id}, ${pair.senderId}, ${pair.recipientId}, ${start}::timestamp
    WHERE NOT EXISTS (
      SELECT 1 FROM users WHERE id IN (${pair.senderId}, ${pair.recipientId})
        AND lower(username) = ${ACTIVITY_EXCLUDED_USERNAME}
    )
    ON CONFLICT (id) DO NOTHING
  `
}

async function sessionAction(tx: Tx, userId: string, body: Extract<Action, { id: string }>) {
  if (!idValid(body.id)) throw new Conflict()
  const where = { id: body.id, ...participating([userId]) }
  const target = await tx.focusSession.findFirst({ where })
  if (!target) throw new Conflict()
  const { senderId, recipientId } = target
  await lockTimers(tx, senderId, recipientId)
  const pair = await tx.focusSession.findFirst({ where })
  if (!pair) throw new Conflict()
  const sender = userId === senderId
  const now = new Date()
  const key = { id: pair.id }
  if (pair.status === 'pending') {
    if ((sender && body.action === 'withdraw') || (!sender && body.action === 'reject')) {
      await tx.focusSession.delete({ where: key })
      if (!sender) {
        const { username } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { username: true } })
        await tx.notification.create({ data: { userId: senderId, type: 'FOCUS_FRIEND', title: username, message: 'Declined your invitation.' } })
      }
      return
    }
    if (sender || body.action !== 'start' || pair.expiresAt <= now) throw new Conflict()
    const ids = [senderId, recipientId]
    if ((!pair.joinId && !await tx.focusFriend.findFirst({ where: { ...between(senderId, recipientId), accepted: true } })) ||
        await tx.focusSession.findFirst({ where: { ...participating(ids), status: 'active' } }) ||
        (await runningGroups(tx, ids, +now)).length ||
        await tx.pomodoroSession.findFirst({ where: personalTimers(pair.joinId ? [senderId] : ids) })) throw new Conflict()
    const join = pair.joinId ? await joinableTimer(tx, recipientId, pair.joinId) : null
    if (join && (+join.end !== +pair.phaseEnd || join.tracker !== (pair.phase === 'tracker'))) throw new Conflict()
    await dismissResults(tx, ids)
    const task = join ? join.session.taskRecordId ?? join.session.workProjectId : (await taskFor(tx, userId, body.taskId))?.id
    if (join && !join.tracker) {
      // Acceptance starts shared time without changing the owner's deadline.
      const start = new Date()
      if (pair.expiresAt <= start || join.end <= start) throw new Conflict()
      await tx.pomodoroSession.update({ where: { id: join.session.id }, data: { status: 'PAIRED' } })
      await tx.focusSession.update({ where: key, data: {
        status: 'active', phase: 'focus', phaseStart: start, phaseEnd: join.end, recipientTask: task,
      } })
      await recordSessionStart(tx, pair, start)
      return
    }
    const expiresAt = new Date(Math.min(+now + 300000, join?.end.getTime() ?? Infinity))
    await tx.focusSession.update({ where: key, data: {
      status: 'waiting', expiresAt, phaseEnd: join?.end ?? expiresAt, recipientTask: task,
    } })
    return
  }
  const waiting = waitingStatuses.includes(pair.status)
  if (waiting && body.action === 'leave') {
    await tx.focusSession.delete({ where: key })
    return
  }
  if (waiting && pair.expiresAt <= now) throw new Conflict()
  if (waiting && body.action === 'ready') {
    const own = sender ? 'sender_ready' : 'recipient_ready'
    if (pair.status === own) return
    if (pair.status === 'waiting') {
      await tx.focusSession.update({ where: key, data: { status: own } })
      return
    }
    // Only the second participant can reach here, under both timer locks.
    const ids = pair.joinId ? [senderId] : [senderId, recipientId]
    if (await tx.pomodoroSession.findFirst({ where: personalTimers(ids) }) ||
        (await runningGroups(tx, [senderId, recipientId], +now)).length) throw new Conflict()
    const join = pair.joinId ? await joinableTimer(tx, recipientId, pair.joinId) : null
    if (join && (+join.end !== +pair.phaseEnd || join.tracker !== (pair.phase === 'tracker'))) throw new Conflict()
    const start = new Date()
    if (pair.expiresAt <= start) throw new Conflict()
    if (join?.tracker) {
      // Only stop the personal tracker after the owner and guest have both agreed.
      await finishSession(tx, join.session, SessionStatus.CANCELLED, {
        status: 'CANCELLED', remainingSeconds: Math.max(0, Math.round((+join.end - +start) / 1000)),
      }, start)
    } else if (join) {
      await tx.pomodoroSession.update({ where: { id: join.session.id }, data: { status: 'PAIRED' } })
    }
    await tx.focusSession.update({ where: key, data: {
      status: 'active', phase: 'focus', phaseStart: start,
      phaseEnd: join && !join.tracker ? join.end : new Date(+start + pair.minutes * 60000),
    } })
    await recordSessionStart(tx, pair, start)
    return join?.tracker ? [recipientId] : undefined
  }
  if (pair.status === 'complete' && body.action === 'leave') {
    await tx.focusSession.update({ where: key, data: sender ? { senderDone: true } : { recipientDone: true } })
    return
  }
  if (!waiting && (pair.status !== 'active' || pair.phaseEnd <= now)) throw new Conflict()
  if (waiting && body.action !== 'task') throw new Conflict()
  if (body.action === 'leave' || body.action === 'skip') {
    if (body.action === 'skip' && body.end !== +pair.phaseEnd) throw new Conflict()
    await advance(tx, pair, now, body.action, userId)
    return [senderId, recipientId]
  }
  if (body.action === 'heart' && !pair.senderDone && !pair.recipientDone) {
    const last = sender ? pair.senderHeart : pair.recipientHeart
    if (last && +now - +last < 1000) throw new Conflict()
    await tx.focusSession.update({ where: key, data: sender ? { senderHeart: now } : { recipientHeart: now } })
    return
  }
  if (body.action === 'task') {
    const task = await taskFor(tx, userId, body.taskId)
    if (!task && body.taskId !== null) throw new Conflict()
    const taskId = task?.id ?? null
    await tx.focusSession.update({ where: key, data: sender ? { senderTask: taskId } : { recipientTask: taskId } })
    return
  }
  throw new Conflict()
}

export async function act(userId: string, body: Action) {
  if (!body || typeof body !== 'object') throw new Conflict()
  const stopped = await prisma.$transaction(async tx => {
    if ('friendId' in body) {
      await friendAction(tx, userId, body)
      return
    }
    return sessionAction(tx, userId, body)
  }, { timeout: 30000 })
  if (stopped) await Promise.allSettled(stopped.map(id => flushTogglExports(id)))
}
