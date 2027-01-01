import { prisma } from '@/lib/db'
import { endReplacedSubscription } from '@/lib/paddleSubscription'
import { recordProPurchase } from '@/lib/proPurchase'

// Ignore late subscription events once the account has permanent Pro access.
export function subscriptionUser(id: string) {
  return { id, OR: [{ isPro: false }, { proExpiresAt: { not: null } }] }
}

// A late event about a replaced subscription must not touch the one that took its place.
export function currentSubscriptionUser(id: string, subscriptionId?: string) {
  return {
    AND: [
      subscriptionUser(id),
      { OR: [
        { paddleSubscriptionId: null },
        // Older transaction webhooks stored txn_ instead of the linked sub_ ID.
        { paddleSubscriptionId: { startsWith: 'txn_' } },
        ...(subscriptionId ? [{ paddleSubscriptionId: subscriptionId }] : []),
      ] },
    ],
  }
}

export function isLifetimePrice(priceId?: string) {
  return Boolean(priceId && priceId === process.env.PADDLE_PRICE_ID_PRO_LIFETIME)
}

// Only called for verified, paid one-time transactions.
export async function activateLifetime(userId: string, transaction: Record<string, unknown>) {
  const access = { isPro: true, proExpiresAt: null, paddleCancelAt: null }
  const user = await prisma.user.update({
    where: { id: userId },
    data: access,
    select: { id: true, email: true, paddleSubscriptionId: true },
  })
  await recordProPurchase(transaction, userId, process.env.PADDLE_PRICE_ID_PRO_LIFETIME)
  // Keep the ID until Paddle confirms, so that a retried webhook can still stop the old subscription.
  await endReplacedSubscription(user)
  await prisma.user.updateMany({
    where: { id: userId, paddleSubscriptionId: user.paddleSubscriptionId },
    data: { paddleSubscriptionId: null },
  })
  return { ...access, paddleSubscriptionId: null }
}
