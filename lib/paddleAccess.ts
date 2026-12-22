import { prisma } from '@/lib/db'
import { recordHolidayPurchase } from '@/lib/holidayPurchase'

// Ignore late subscription events once the account has permanent Pro access.
export function subscriptionUser(id: string) {
  return { id, OR: [{ isPro: false }, { proExpiresAt: { not: null } }] }
}

export function isLifetimePrice(priceId?: string) {
  return Boolean(priceId && priceId === process.env.PADDLE_PRICE_ID_PRO_LIFETIME)
}

// Only called for verified, paid one-time transactions.
export async function activateLifetime(userId: string, transaction: Record<string, unknown>) {
  const data = { isPro: true, proExpiresAt: null, paddleSubscriptionId: null, paddleCancelAt: null }
  await prisma.user.update({ where: { id: userId }, data })
  await recordHolidayPurchase(transaction, userId, process.env.PADDLE_PRICE_ID_PRO_LIFETIME)
  return data
}
