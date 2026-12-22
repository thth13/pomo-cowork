import { prisma } from '@/lib/db'
import { HOLIDAY_PURCHASE } from '@/lib/paywallEventTypes'

// Only call with a signed Paddle webhook or a transaction retrieved from Paddle.
export async function recordHolidayPurchase(transaction: Record<string, unknown>, userId: string, priceId?: string) {
  const custom = transaction.custom_data as { userId?: string; holiday2026?: unknown } | null
  const details = transaction.details as { totals?: { discount?: string; grand_total?: string } } | null
  if (custom?.holiday2026 !== 'checkout' || custom.userId !== userId || !priceId
    || typeof transaction.id !== 'string' || !transaction.id.startsWith('txn_')
    || (transaction.status !== 'paid' && transaction.status !== 'completed')
    || !(Number(details?.totals?.discount) > 0) || !(Number(details?.totals?.grand_total) > 0)) return

  const plan = priceId === process.env.PADDLE_PRICE_ID_PRO_LIFETIME ? 'lifetime'
    : priceId === process.env.PADDLE_PRICE_ID_PRO_YEARLY ? 'yearly'
    : priceId === process.env.PADDLE_PRICE_ID_PRO_MONTHLY ? 'monthly' : null
  if (!plan) return

  try {
    // Activation, transaction.paid and transaction.completed can arrive in any order.
    await prisma.paywallEvent.createMany({
      data: [{
        id: 'holiday2026:' + transaction.id,
        event: HOLIDAY_PURCHASE,
        userId,
        isAuthenticated: true,
        plan,
        pagePath: '/api/paddle/checkout',
      }],
      skipDuplicates: true,
    })
  } catch (error) {
    console.error('Could not log holiday purchase', transaction.id, error)
  }
}
