import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { flushTogglExports } from '@/lib/toggl'
import { prisma } from '@/lib/db'
import { notifyChatRemoval } from '@/lib/chatRemoval'
import { verifyToken, getTokenFromHeader } from '@/lib/auth'
import { resolveExistingOrAnonymousUserId } from '@/lib/anonymousServer'
import { SessionStatus, SessionType } from '@/types'
import { finishSession } from '@/lib/finishSession'

export const dynamic = 'force-dynamic'

const SESSION_TYPES = new Set(Object.values(SessionType))
const SESSION_STATUSES = new Set(Object.values(SessionStatus))

// PUT /api/sessions/[id] - Update session (supports anonymous users)
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const authHeader = request.headers.get('authorization')
    const token = getTokenFromHeader(authHeader)
    const {
      status,
      endedAt,
      completedAt,
      anonymousId,
      pausedAt,
      timeRemaining,
      startedAt,
      task,
      duration,
      type,
      expectedUpdatedAt,
    } = await request.json()

    const effectiveUserId = await resolveExistingOrAnonymousUserId(
      prisma,
      token,
      anonymousId
    )

    if (!effectiveUserId) {
      return NextResponse.json(
        { error: 'Authentication or anonymous ID required' },
        { status: 401 }
      )
    }

    const updateData: Record<string, any> = {}

    if (status !== undefined && !SESSION_STATUSES.has(status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
    }

    if (status !== undefined) {
      updateData.status = status
    }

    if (endedAt !== undefined) {
      const date = endedAt ? new Date(endedAt) : null
      if (date && Number.isNaN(date.getTime())) {
        return NextResponse.json({ error: 'Invalid endedAt' }, { status: 400 })
      }
      updateData.endedAt = date
    }

    if (completedAt !== undefined) {
      const date = completedAt ? new Date(completedAt) : null
      if (date && Number.isNaN(date.getTime())) {
        return NextResponse.json({ error: 'Invalid completedAt' }, { status: 400 })
      }
      updateData.completedAt = date
    }

    if (pausedAt !== undefined) {
      const date = pausedAt ? new Date(pausedAt) : null
      if (date && Number.isNaN(date.getTime())) {
        return NextResponse.json({ error: 'Invalid pausedAt' }, { status: 400 })
      }
      updateData.pausedAt = date
    }

    if (timeRemaining !== undefined) {
      if (!Number.isInteger(timeRemaining) || timeRemaining < 0) {
        return NextResponse.json({ error: 'Invalid timeRemaining' }, { status: 400 })
      }
      updateData.remainingSeconds = timeRemaining
    }

    if (startedAt !== undefined) {
      const date = new Date(startedAt)
      if (Number.isNaN(date.getTime())) {
        return NextResponse.json({ error: 'Invalid startedAt' }, { status: 400 })
      }
      updateData.startedAt = date
    }

    if (task !== undefined) {
      if (typeof task !== 'string' || !task.trim()) {
        return NextResponse.json({ error: 'Invalid task' }, { status: 400 })
      }
      updateData.task = task.trim()
    }

    if (duration !== undefined) {
      if (!Number.isInteger(duration) || duration < 0) {
        return NextResponse.json({ error: 'Invalid duration' }, { status: 400 })
      }
      updateData.duration = duration
    }

    if (type !== undefined) {
      if (!SESSION_TYPES.has(type)) {
        return NextResponse.json({ error: 'Invalid type' }, { status: 400 })
      }
      updateData.type = type
    }

    if (status === SessionStatus.COMPLETED || status === SessionStatus.CANCELLED) {
      const completionResult = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`
          SELECT 1::int AS lock_acquired
          FROM pg_advisory_xact_lock(hashtext(${effectiveUserId}))
        `

        const session = await tx.pomodoroSession.findFirst({
          where: {
            id: params.id,
            userId: effectiveUserId,
          },
        })

        if (!session) {
          return null
        }

        if (expectedUpdatedAt !== undefined && session.updatedAt.toISOString() !== expectedUpdatedAt) throw new Error('TIMER_CONFLICT')

        if (status === SessionStatus.CANCELLED && session.status !== SessionStatus.ACTIVE && session.status !== SessionStatus.PAUSED) {
          // Another client may already have completed it. Preserve its final result.
          return { session, progression: null }
        }

        if (status === SessionStatus.CANCELLED && session.type !== SessionType.TIME_TRACKING) {
          return {
            stopped: true,
            session: await tx.pomodoroSession.update({ where: { id: session.id }, data: updateData }),
            progression: null,
          }
        }

        if (session.status === 'PAIRED') throw new Error('TIMER_CONFLICT')
        return finishSession(tx, session, status, updateData)
      })

      if (!completionResult) {
        return NextResponse.json({
          id: params.id,
          status,
          alreadyRemoved: true,
        })
      }

      if ('stopped' in completionResult && completionResult.stopped && token) {
        try {
          await flushTogglExports(effectiveUserId, params.id)
        } catch {
          console.error('Toggl export deferred until the next timer stop')
        }
      }

      const rankUp = completionResult.progression?.rankUp
      if (rankUp?.shouldNotify) {
        try {
          const title = `New rank: ${rankUp.rankName}`
          const message = `Congratulations! You reached ${rankUp.rankName} with ${rankUp.experience.toLocaleString('en-US')} XP.`

          // Raw SQL avoids stale generated-client enum validation in long-running dev processes.
          await prisma.$executeRaw`
            INSERT INTO "notifications" ("id", "userId", "type", "title", "message", "createdAt")
            VALUES (
              ${randomUUID()},
              ${effectiveUserId},
              CAST('RANK_UP' AS "NotificationType"),
              ${title},
              ${message},
              CURRENT_TIMESTAMP
            )
          `
        } catch (error) {
          console.error('Failed to create rank-up notification:', error)
        }
      }

      return NextResponse.json({
        ...completionResult.session,
        progression: completionResult.progression,
      })
    }

    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT 1::int AS lock_acquired FROM pg_advisory_xact_lock(hashtext(${effectiveUserId}))`
      const current = await tx.pomodoroSession.findFirst({ where: { id: params.id, userId: effectiveUserId } })
      if (current && (!['ACTIVE', 'PAUSED'].includes(current.status) || (expectedUpdatedAt !== undefined && current.updatedAt.toISOString() !== expectedUpdatedAt))) {
        throw new Error('TIMER_CONFLICT')
      }
      return tx.pomodoroSession.updateMany({
      where: {
        id: params.id,
        userId: effectiveUserId,
      },
      data: updateData,
      })
    })

    if (result.count === 0) {
      const isTerminalUpdate =
        status === SessionStatus.CANCELLED ||
        status === SessionStatus.COMPLETED

      if (isTerminalUpdate) {
        return NextResponse.json({
          id: params.id,
          status,
          alreadyRemoved: true,
        })
      }

      return NextResponse.json(
        { error: 'Session not found' },
        { status: 404 }
      )
    }

    const updatedSession = await prisma.pomodoroSession.findUnique({
      where: { id: params.id },
    })

    if (!updatedSession) {
      return NextResponse.json(
        { error: 'Session not found' },
        { status: 404 }
      )
    }

    return NextResponse.json(updatedSession)

  } catch (error) {
    if (error instanceof Error && error.message === 'TIMER_CONFLICT') return NextResponse.json({ error: 'STALE' }, { status: 409 })
    console.error('Update session error:', error)
    return NextResponse.json(
      { error: 'Server error' },
      { status: 500 }
    )
  }
}

// DELETE /api/sessions/[id] - Delete session and related chat message
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const authHeader = request.headers.get('authorization')
    const token = getTokenFromHeader(authHeader)

    if (!token) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const payload = verifyToken(token)
    if (!payload) {
      return NextResponse.json(
        { error: 'Invalid token' },
        { status: 401 }
      )
    }

    const session = await prisma.pomodoroSession.findFirst({
      where: {
        id: params.id,
        userId: payload.userId
      }
    })

    if (!session) {
      return NextResponse.json(
        { error: 'Session not found' },
        { status: 404 }
      )
    }

    if (session.status === 'PAIRED') return NextResponse.json({ error: 'STALE' }, { status: 409 })

    // Delete related chat messages (work_start and session_complete messages for this session)
    // We'll delete messages that match the session's task and were created around the same time
    const sessionStart = new Date(session.startedAt)
    const timeBuffer = 10000 // 10 seconds buffer
    const startTimeMin = new Date(sessionStart.getTime() - timeBuffer)
    const startTimeMax = new Date(sessionStart.getTime() + timeBuffer)

    const chatWhere = {
      where: {
        userId: payload.userId,
        roomId: session.roomId ?? null,
        actionTask: session.task,
        actionType: { in: ['work_start', 'session_complete', 'time_tracking_start'] },
        createdAt: {
          gte: startTimeMin,
          lte: session.completedAt 
            ? new Date(new Date(session.completedAt).getTime() + timeBuffer)
            : startTimeMax
        }
      }
    }

    const messagesToDelete = await prisma.chatMessage.findMany({
      ...chatWhere,
      select: { id: true }
    })

    await prisma.chatMessage.deleteMany(chatWhere)

    // Delete the session
    await prisma.pomodoroSession.delete({
      where: { id: params.id }
    })

    const removedMessageIds = messagesToDelete.map((m) => m.id)
    await notifyChatRemoval(removedMessageIds)

    return NextResponse.json({ success: true, removedMessageIds })

  } catch (error) {
    console.error('Delete session error:', error)
    return NextResponse.json(
      { error: 'Server error' },
      { status: 500 }
    )
  }
}
