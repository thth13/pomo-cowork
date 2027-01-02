import { extendedStatuses } from '@/lib/timeEntries'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getEffectiveMinutes } from '@/lib/sessionStats'
import { syncExpiredProStatus } from '@/lib/pro'

export const dynamic = 'force-dynamic'

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const userId = params.id

    // Get user profile
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        email: true,
        avatarUrl: true,
        description: true,
        createdAt: true,
        isPro: true,
        proExpiresAt: true,
        lastSeenAt: true,
        profileViews: true,
        experience: true,
        _count: {
          select: {
            sessions: true,
            followers: true
          }
        }
      }
    })

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const syncedUser = await syncExpiredProStatus(user)

    // Get user statistics (focus time includes WORK + TIME_TRACKING, including manual stops)
    const focusSessions = await prisma.pomodoroSession.findMany({
      where: {
        userId,
        status: { in: ['COMPLETED', 'CANCELLED'] },
        type: { in: ['WORK', 'TIME_TRACKING'] },
      },
      select: {
        startedAt: true,
        endedAt: true,
        completedAt: true,
        duration: true,
        remainingSeconds: true,
        pausedAt: true,
      },
    })

    const totalFocusMinutes = focusSessions.reduce((sum, session) => sum + getEffectiveMinutes(session), 0)

    const totalSessions = await prisma.pomodoroSession.count({
      where: { userId, status: { notIn: extendedStatuses } },
    })

    // Get completed sessions count
    const completedSessions = await prisma.pomodoroSession.count({
      where: {
        userId,
        status: 'COMPLETED'
      }
    })

    // Get current active session
    const activeSession = await prisma.pomodoroSession.findFirst({
      where: {
        userId,
        status: { in: ['ACTIVE', 'PAUSED'] },
        OR: [{ projectId: null }, { project: { visibility: 'PUBLIC' } }],
      },
      select: {
        id: true,
        task: true,
        type: true,
        startedAt: true,
        duration: true,
        status: true,
        pausedAt: true,
        remainingSeconds: true,
      },
      orderBy: { startedAt: 'desc' },
    })

    // Get recent sessions (last 7 days)
    const recentSessions = await prisma.pomodoroSession.findMany({
      where: {
        userId,
        status: { notIn: extendedStatuses },
        OR: [{ projectId: null }, { project: { visibility: 'PUBLIC' } }],
        createdAt: {
          gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
        }
      },
      select: {
        id: true,
        task: true,
        type: true,
        status: true,
        duration: true,
        createdAt: true,
        completedAt: true
      },
      orderBy: {
        createdAt: 'desc'
      },
      take: 10
    })

    // Calculate total focus time in hours
    const totalWorkHours = Math.round((totalFocusMinutes / 60) * 10) / 10

    // Calculate completion rate
    const completionRate = totalSessions > 0 ? Math.round((completedSessions / totalSessions) * 100) : 0

    return NextResponse.json({
      user: {
        id: syncedUser.id,
        username: syncedUser.username,
        avatarUrl: syncedUser.avatarUrl,
        description: syncedUser.description,
        createdAt: syncedUser.createdAt,
        isPro: syncedUser.isPro,
        lastSeenAt: syncedUser.lastSeenAt,
        profileViews: syncedUser.profileViews,
        experience: syncedUser.experience,
        totalSessions: syncedUser._count.sessions,
        followers: syncedUser._count.followers
      },
      stats: {
        totalSessions,
        completedSessions,
        totalWorkHours,
        completionRate
      },
      activeSession,
      recentSessions
    })

  } catch (error) {
    console.error('Error fetching user profile:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
