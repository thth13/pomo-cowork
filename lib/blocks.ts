import { prisma } from '@/lib/db'
import { advance, between, lockTimers } from '@/lib/friends/sessions'

export async function blockedIds(userId: string) {
  const rows = await prisma.userBlock.findMany({ where: { blockerId: userId }, select: { blockedId: true } })
  return rows.map((row) => row.blockedId)
}

export async function listBlocked(userId: string) {
  const rows = await prisma.userBlock.findMany({
    where: { blockerId: userId },
    orderBy: { createdAt: 'desc' },
    select: { blocked: { select: { id: true, username: true, displayName: true, avatarUrl: true } } },
  })
  return rows.map((row) => row.blocked)
}

/** Blocking also ends the friendship and any session the two share. Returns false if there is nobody to block. */
export async function blockUser(userId: string, blockedId: string) {
  return prisma.$transaction(async (tx) => {
    await lockTimers(tx, userId, blockedId)
    const target = await tx.user.findFirst({ where: { id: blockedId, isAnonymous: false }, select: { id: true } })
    if (!target) return false
    const key = { blockerId: userId, blockedId }
    await tx.userBlock.upsert({ where: { blockerId_blockedId: key }, create: key, update: {} })
    const pair = between(userId, blockedId)
    const active = await tx.focusSession.findFirst({ where: { ...pair, status: 'active' } })
    // Leaving first records the time both have already focused.
    if (active) await advance(tx, active, new Date(), 'leave', userId)
    await tx.focusSession.deleteMany({ where: { ...pair, status: { not: 'active' } } })
    await tx.focusFriend.deleteMany({ where: pair })
    return true
  }, { timeout: 30000 })
}
