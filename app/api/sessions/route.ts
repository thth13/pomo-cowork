import { recordUserCountry } from '@/lib/userCountry'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { verifyToken, getTokenFromHeader } from '@/lib/auth'
import { resolveExistingOrAnonymousUserId } from '@/lib/anonymousServer'
import { isClientSessionId } from '@/lib/offlineSessions'
import { SessionType } from '@/types'
import { leaveRunningGroups } from '@/lib/groups/settle'
import { dismissResults, waitingStatuses, participating, settleDue } from '@/lib/friends/sessions'

export const dynamic = 'force-dynamic'

const SESSION_TYPES = new Set(Object.values(SessionType))

// GET /api/sessions - Get user's sessions
export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization')
    const token = getTokenFromHeader(authHeader)

    if (!token) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const { searchParams } = new URL(request.url)
    const page = Math.max(parseInt(searchParams.get('page') || '1', 10), 1)
    const limitParam = parseInt(searchParams.get('limit') || '50', 10)
    const limit = Math.min(Math.max(limitParam, 1), 100)
    const skip = (page - 1) * limit

    const payload = verifyToken(token)
    if (!payload) {
      return NextResponse.json(
        { error: 'Invalid token' },
        { status: 401 }
      )
    }

    if (searchParams.get('activeOnly') === '1') {
      const activeSession = await prisma.pomodoroSession.findFirst({
        where: {
          userId: payload.userId,
          status: { in: ['ACTIVE', 'PAUSED'] },
        },
        orderBy: { startedAt: 'desc' },
      })

      return NextResponse.json(activeSession ? [activeSession] : [])
    }

    await settleDue(payload.userId)
    const total = await prisma.pomodoroSession.count({
      where: { userId: payload.userId },
    })

    const sessions = await prisma.pomodoroSession.findMany({
      where: { userId: payload.userId },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit
    })

    return NextResponse.json(sessions, {
      headers: {
        'X-Total-Count': total.toString(),
        'X-Page': page.toString(),
        'X-Limit': limit.toString(),
      }
    })

  } catch (error) {
    console.error('Get sessions error:', error)
    return NextResponse.json(
      { error: 'Server error' },
      { status: 500 }
    )
  }
}

// POST /api/sessions - Create new session (supports anonymous users)
export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization')
    const token = getTokenFromHeader(authHeader)
    const { task, duration, type, anonymousId, startedAt, roomId, projectId, workProjectId, taskRecordId, expectedSessionId, id } = await request.json()

    if (
      typeof task !== 'string' ||
      !task.trim() ||
      !Number.isInteger(duration) ||
      duration < 1 ||
      !SESSION_TYPES.has(type)
    ) {
      return NextResponse.json(
        { error: 'Invalid task, duration or type' },
        { status: 400 }
      )
    }

    const userId = await resolveExistingOrAnonymousUserId(
      prisma,
      token,
      anonymousId,
      { createAnonymous: true }
    )
    if (!userId) {
      return NextResponse.json(
        { error: 'Authentication or anonymous ID required' },
        { status: 401 }
      )
    }

    await recordUserCountry(request, userId)

    const normalizedStartedAt = (() => {
      if (startedAt === undefined) return undefined
      if (typeof startedAt !== 'string') return null
      const dt = new Date(startedAt)
      if (Number.isNaN(dt.getTime())) {
        return null
      }
      return dt
    })()

    if (normalizedStartedAt === null) {
      return NextResponse.json({ error: 'Invalid startedAt' }, { status: 400 })
    }

    const normalizedRoomId = (() => {
      if (typeof roomId !== 'string') return null
      const trimmed = roomId.trim()
      return trimmed ? trimmed : null
    })()

    if (normalizedRoomId) {
      const room = await prisma.room.findUnique({
        where: { id: normalizedRoomId },
        select: { id: true, privacy: true, ownerId: true },
      })

      if (!room) {
        return NextResponse.json({ error: 'Invalid room' }, { status: 400 })
      }

      if (room.privacy === 'PRIVATE') {
        if (userId !== room.ownerId) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
        }
      }
    }

    let focusProjectId: string | null = null
    if (projectId != null) {
      const payload = token ? verifyToken(token) : null
      if (typeof projectId !== 'string' || !payload || payload.userId !== userId) {
        return NextResponse.json({ error: 'Invalid project' }, { status: 400 })
      }
      const project = await prisma.project.findFirst({ where: { id: projectId, userId }, select: { id: true } })
      if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
      if (type === SessionType.WORK || type === SessionType.TIME_TRACKING) focusProjectId = project.id
    }

    let workProject: { id: string; title: string } | null = null
    let todo: { id: string; title: string } | null = null
    if (workProjectId != null) {
      if (typeof workProjectId !== 'string' || (taskRecordId != null && typeof taskRecordId !== 'string')) {
        return NextResponse.json({ error: 'Invalid project or task' }, { status: 400 })
      }
      workProject = await prisma.task.findFirst({ where: { id: workProjectId, userId, parentId: null }, select: { id: true, title: true } })
      if (!workProject) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
      if (taskRecordId != null) {
        todo = await prisma.task.findFirst({ where: { id: taskRecordId, userId, parentId: workProject.id }, select: { id: true, title: true } })
        if (!todo) return NextResponse.json({ error: 'Task not found' }, { status: 404 })
      }
    } else if (taskRecordId != null) {
      return NextResponse.json({ error: 'A task requires a project' }, { status: 400 })
    }

    // A client that lost the reply asks again with the same ID.
    const sessionId = isClientSessionId(id) ? id : undefined
    if (sessionId) {
      const existing = await prisma.pomodoroSession.findUnique({ where: { id: sessionId } })
      if (existing) return existing.userId === userId
        ? NextResponse.json(existing)
        : NextResponse.json({ error: 'STALE' }, { status: 409 })
    }

    if (token) await settleDue(userId)
    const session = await prisma.$transaction(async (tx) => {
      // Serialize session creation per user, including concurrent browser tabs.
      await tx.$queryRaw`
        SELECT 1::int AS lock_acquired
        FROM pg_advisory_xact_lock(hashtext(${userId}))
      `

      if (token) {
        const mine = participating([userId])
        const pairs = await tx.focusSession.findMany({ where: mine, select: { status: true, expiresAt: true } })
        if (pairs.some(pair => pair.status === 'active' || (waitingStatuses.includes(pair.status) && pair.expiresAt > new Date()))) throw new Error('TIMER_CONFLICT')
        if (pairs.some(pair => pair.status === 'pending')) await tx.focusSession.deleteMany({ where: { ...mine, status: 'pending' } })
        if (pairs.some(pair => pair.status === 'complete')) await dismissResults(tx, [userId])
      }

      if (expectedSessionId !== undefined) {
        const existing = await tx.pomodoroSession.findFirst({ where: { userId, status: { in: ['ACTIVE', 'PAUSED'] } } })
        if ((existing?.id ?? null) !== expectedSessionId) throw new Error('TIMER_CONFLICT')
      }

      await leaveRunningGroups(tx, userId)

      await tx.pomodoroSession.updateMany({
        where: {
          userId,
          status: {
            in: ['ACTIVE', 'PAUSED']
          }
        },
        data: {
          status: 'CANCELLED',
          endedAt: new Date()
        }
      })

      return tx.pomodoroSession.create({
        data: {
          ...(sessionId ? { id: sessionId } : {}),
          userId,
          projectId: focusProjectId,
          ...(normalizedRoomId ? { roomId: normalizedRoomId } : {}),
          workProjectId: workProject?.id ?? null,
          taskRecordId: todo?.id ?? null,
          projectName: workProject?.title ?? null,
          task: todo?.title ?? task.trim(),
          duration,
          type: type as string,
          status: 'ACTIVE',
          remainingSeconds: duration * 60,
          originalStartedAt: normalizedStartedAt ?? new Date(),
          ...(normalizedStartedAt ? { startedAt: normalizedStartedAt } : {}),
        }
      })
    })

    return NextResponse.json(session)

  } catch (error) {
    if (error instanceof Error && error.message === 'TIMER_CONFLICT') return NextResponse.json({ error: 'STALE' }, { status: 409 })
    console.error('Create session error:', error)
    return NextResponse.json(
      { error: 'Server error' },
      { status: 500 }
    )
  }
}
