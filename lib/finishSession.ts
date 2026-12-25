import type { PomodoroSession, Prisma } from '@prisma/client'
import { SessionStatus, SessionType } from '@/types'
import { recordFocusAchievements } from '@/lib/journal/stats'
import {
  calculateExperienceReward,
  getRank,
  getNextStreak,
  getUtcDayStart,
} from '@/lib/ranks'

// The caller holds the user's timer lock and has validated the transition.
export async function finishSession(
  tx: Prisma.TransactionClient,
  session: PomodoroSession,
  status: SessionStatus.COMPLETED | SessionStatus.CANCELLED,
  updateData: Record<string, any>,
  progressionDate = new Date(),
) {
  const effectiveUserId = session.userId
  const user = await tx.user.findUnique({
    where: { id: effectiveUserId },
    select: {
      experience: true,
      currentStreak: true,
      longestStreak: true,
      lastStreakDate: true,
      isAnonymous: true,
    },
  })

  if (!user) {
    return null
  }

  if (session.status === SessionStatus.COMPLETED) {
    return {
      session,
      progression: {
        experience: user.experience,
        currentStreak: user.currentStreak,
        longestStreak: user.longestStreak,
        experienceAwarded: session.experienceAwarded,
        awardedNow: false,
        rankUp: null,
      },
    }
  }

  if (
    session.status !== SessionStatus.ACTIVE &&
    session.status !== SessionStatus.PAUSED &&
    session.status !== 'PAIRED'
  ) {
    return {
      session,
      progression: {
        experience: user.experience,
        currentStreak: user.currentStreak,
        longestStreak: user.longestStreak,
        experienceAwarded: 0,
        awardedNow: false,
        rankUp: null,
      },
    }
  }

  const isTrackingStop = status === SessionStatus.CANCELLED
  // The tracker is a countdown internally; persist elapsed minutes at its end.
  const trackedMinutes = isTrackingStop
    ? Math.max(0, Math.round((session.duration * 60 - (updateData.remainingSeconds ?? session.remainingSeconds ?? session.duration * 60)) / 60))
    : session.duration
  const completionUpdateData = {
    ...updateData,
    completedAt: isTrackingStop ? null : updateData.completedAt ?? progressionDate,
    endedAt: updateData.endedAt ?? progressionDate,
    pausedAt: null,
    remainingSeconds: 0,
    ...(isTrackingStop ? { duration: trackedMinutes } : {}),
  }
  const earnsExperience =
    session.type === SessionType.WORK ||
    session.type === SessionType.TIME_TRACKING
  const extendsStreak = earnsExperience && trackedMinutes > 0
  const nextStreak = extendsStreak
    ? getNextStreak(
        user.currentStreak,
        user.lastStreakDate,
        progressionDate
      )
    : user.currentStreak
  const experienceAwarded = earnsExperience
    ? calculateExperienceReward(
        trackedMinutes,
        extendsStreak ? nextStreak : 1
      )
    : 0
  const longestStreak = Math.max(user.longestStreak, nextStreak)
  // A session that arrives late must not move the streak back.
  const progressionDay = getUtcDayStart(progressionDate)
  const lastStreakDate = user.lastStreakDate && user.lastStreakDate > progressionDay ? user.lastStreakDate : progressionDay
  const previousRank = getRank(user.experience)
  const updatedExperience = user.experience + experienceAwarded
  const updatedRank = getRank(updatedExperience)
  const rankChanged = updatedRank.id !== previousRank.id

  const [updatedSession, updatedUser] = await Promise.all([
    tx.pomodoroSession.update({
      where: { id: session.id },
      data: {
        ...completionUpdateData,
        experienceAwarded,
      },
    }),
    tx.user.update({
      where: { id: effectiveUserId },
      data: {
        experience: { increment: experienceAwarded },
        ...(extendsStreak
          ? {
              currentStreak: nextStreak,
              longestStreak,
              lastStreakDate,
            }
          : {}),
      },
      select: {
        experience: true,
        currentStreak: true,
        longestStreak: true,
      },
    }),
  ])

  if (earnsExperience && !user.isAnonymous) {
    const seconds = isTrackingStop
      ? session.duration * 60 - (updateData.remainingSeconds ?? session.remainingSeconds ?? session.duration * 60)
      : updatedSession.duration * 60
    if (seconds > 0) {
      await tx.$executeRaw`
        INSERT INTO "toggl_exports" ("sessionId", "userId", "description", "start", "seconds", "togglProjectId")
        SELECT ${session.id}, c."userId", ${updatedSession.task}, ${session.originalStartedAt ?? session.startedAt}, ${seconds}, m."togglProjectId"
        FROM "toggl_connections" c
        LEFT JOIN "projects" p ON p.id = ${updatedSession.projectId} AND p."userId" = c."userId"
        LEFT JOIN "toggl_project_mappings" m ON m."userId" = c."userId" AND (
          m."workProjectId" = COALESCE(${updatedSession.workProjectId}::text, p."workProjectId")
          OR (${updatedSession.workProjectId}::text IS NULL AND p."workProjectId" IS NULL AND m."projectId" = p.id)
        )
        WHERE c."userId" = ${effectiveUserId}
        ON CONFLICT ("sessionId") DO NOTHING
      `
    }
  }

  if ((status === SessionStatus.COMPLETED || isTrackingStop) && extendsStreak && !user.isAnonymous) {
    await recordFocusAchievements(tx, effectiveUserId)
  }

  return {
    session: updatedSession,
    stopped: true,
    progression: {
      ...updatedUser,
      experienceAwarded,
      awardedNow: experienceAwarded > 0,
      rankUp: rankChanged
        ? {
            previousRank: previousRank.id,
            rank: updatedRank.id,
            rankName: updatedRank.name,
            experience: updatedExperience,
            shouldNotify: !user.isAnonymous,
          }
        : null,
    },
  }
}
