import { randomUUID } from 'crypto'
import { prisma } from '@/lib/db'

interface RankUp {
  rankName: string
  experience: number
  shouldNotify: boolean
}

export async function notifyRankUp(userId: string, rankUp?: RankUp | null) {
  if (!rankUp?.shouldNotify) return
  try {
    const title = `New rank: ${rankUp.rankName}`
    const message = `Congratulations! You reached ${rankUp.rankName} with ${rankUp.experience.toLocaleString('en-US')} XP.`

    // Raw SQL avoids stale generated-client enum validation in long-running dev processes.
    await prisma.$executeRaw`
      INSERT INTO "notifications" ("id", "userId", "type", "title", "message", "createdAt")
      VALUES (
        ${randomUUID()},
        ${userId},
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
