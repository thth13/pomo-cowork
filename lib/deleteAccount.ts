import { revokeAppleToken } from '@/lib/appleSignIn'
import { notifyChatRemoval } from '@/lib/chatRemoval'
import { prisma } from '@/lib/db'
import { advance, lockTimers, participating } from '@/lib/friends/sessions'
import { cancelSubscriptionNow } from '@/lib/paddleSubscription'
import { deleteFileFromS3 } from '@/lib/s3'
import { deleteAvatarFromBlob } from '@/lib/vercelBlob'

async function deleteStoredFile(url: string | null) {
  if (!url) return
  // Other addresses, such as a Google avatar, are not ours to delete.
  if (url.includes('vercel-storage.com')) await deleteAvatarFromBlob(url)
  else if (url.includes('.amazonaws.com/') || url.includes('cloudfront.net/')) await deleteFileFromS3(url)
}

/** Permanently removes an account and everything it owns. Billing is stopped first, so a failure there deletes nothing. */
export async function deleteAccount(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true, email: true, avatarUrl: true, isPro: true, paddleSubscriptionId: true,
      appleIdentities: { select: { refreshToken: true } },
      ownedRooms: { select: { id: true, avatarUrl: true, backgroundImageUrl: true } },
    },
  })
  if (user.isPro || user.paddleSubscriptionId) await cancelSubscriptionNow(user)

  // These relations only lose their author on delete, so their content has to go explicitly.
  // Messages of a deleted room would otherwise turn up in the general chat.
  const messages = { OR: [{ userId }, { roomId: { in: user.ownedRooms.map((room) => room.id) } }] }
  const shared = await prisma.focusSession.findFirst({ where: { ...participating([userId]), status: 'active' } })
  const removed = await prisma.$transaction(async (tx) => {
    if (shared) {
      await lockTimers(tx, shared.senderId, shared.recipientId)
      const active = await tx.focusSession.findFirst({ where: { id: shared.id, status: 'active' } })
      if (active) {
        // The shared session goes with the account, so end it for both and keep the partner's time.
        const partnerId = active.senderId === userId ? active.recipientId : active.senderId
        const left = await advance(tx, active, new Date(), 'leave', partnerId)
        if (left.status === 'active') await advance(tx, left, new Date(), 'leave', userId)
      }
    }
    const authored = await tx.chatMessage.findMany({ where: messages, select: { id: true } })
    await tx.chatMessage.deleteMany({ where: messages })
    await tx.supportMessage.deleteMany({ where: { userId } })
    await tx.visitorIdentity.deleteMany({ where: { userId } })
    await tx.user.delete({ where: { id: userId } })
    return authored
  }, { timeout: 30000 })

  await Promise.allSettled([
    ...user.appleIdentities.map(async ({ refreshToken }) => {
      if (refreshToken) await revokeAppleToken(refreshToken).catch((error) => console.error('Apple access was not revoked:', error))
    }),
    notifyChatRemoval(removed.map((message) => message.id)),
    ...[user.avatarUrl, ...user.ownedRooms.flatMap((room) => [room.avatarUrl, room.backgroundImageUrl])].map(deleteStoredFile),
  ])
}
