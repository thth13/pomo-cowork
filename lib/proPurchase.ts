import { prisma } from '@/lib/db'
import { HOLIDAY_PURCHASE, PRO_PURCHASE } from '@/lib/paywallEventTypes'

// Only call with a signed Paddle webhook or a transaction retrieved from Paddle.
export async function recordProPurchase(transaction: Record<string, unknown>, userId: string, priceId?: string) {
  const custom = transaction.custom_data as { userId?: string; holiday2026?: unknown } | null
  const details = transaction.details as { totals?: { discount?: string; grand_total?: string } } | null
  if (custom?.userId !== userId || !priceId
    || typeof transaction.id !== 'string' || !transaction.id.startsWith('txn_')
    || (transaction.status !== 'paid' && transaction.status !== 'completed')
    || !(Number(details?.totals?.grand_total) > 0)) return

  const plan = priceId === process.env.PADDLE_PRICE_ID_PRO_LIFETIME ? 'lifetime'
    : priceId === process.env.PADDLE_PRICE_ID_PRO_YEARLY ? 'yearly'
    : priceId === process.env.PADDLE_PRICE_ID_PRO_MONTHLY ? 'monthly' : null
  if (!plan) return

  const holiday = custom.holiday2026 === 'checkout' && Number(details?.totals?.discount) > 0
  try {
    // Activation, transaction.paid and transaction.completed can arrive in any order.
    await prisma.paywallEvent.createMany({
      data: [{
        id: (holiday ? 'holiday2026:' : 'pro:') + transaction.id,
        event: holiday ? HOLIDAY_PURCHASE : PRO_PURCHASE,
        userId,
        isAuthenticated: true,
        plan,
        pagePath: '/api/paddle/checkout',
      }],
      skipDuplicates: true,
    })
  } catch (error) {
    console.error('Could not log Pro purchase', transaction.id, error)
  }
}
