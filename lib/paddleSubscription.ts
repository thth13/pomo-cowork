const PADDLE_API_URL =
  process.env.PADDLE_ENV === 'sandbox'
    ? 'https://sandbox-api.paddle.com'
    : 'https://api.paddle.com'

const SUBSCRIPTION_STATUSES = ['active', 'trialing', 'past_due', 'paused']
const PRO_PRICE_IDS = [process.env.PADDLE_PRICE_ID_PRO_MONTHLY, process.env.PADDLE_PRICE_ID_PRO_YEARLY].filter(Boolean)

interface PaddleListResponse<T> {
  data: T[]
}

interface PaddleCustomer {
  id: string
  email: string
}

interface PaddleSubscriptionScheduledChange {
  action?: string
  effective_at?: string | null
}

interface PaddleSubscriptionManagementUrls {
  cancel?: string | null
}

export interface PaddleSubscription {
  id: string
  status?: string
  canceled_at?: string | null
  next_billed_at?: string | null
  custom_data?: {
    userId?: string
  } | null
  scheduled_change?: PaddleSubscriptionScheduledChange | null
  management_urls?: PaddleSubscriptionManagementUrls | null
}

export async function paddleRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${PADDLE_API_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.PADDLE_API_KEY}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
  })

  const payload = await response.json()

  if (!response.ok) {
    console.error('Paddle cancel subscription error:', payload)
    const message = payload?.error?.detail ?? payload?.error?.message ?? 'Paddle request failed'
    const err = new Error(message) as Error & { code?: string }
    if (response.status === 403) {
      err.code = 'paddle_forbidden'
    }
    throw err
  }

  return payload as T
}

export function getScheduledCancelAt(subscription: PaddleSubscription): string | null {
  if (subscription.scheduled_change?.action === 'cancel') {
    return subscription.scheduled_change.effective_at ?? subscription.next_billed_at ?? null
  }

  return subscription.canceled_at ?? null
}

async function findCustomerIdByEmail(email: string): Promise<string | null> {
  const params = new URLSearchParams({ email, per_page: '1' })
  const response = await paddleRequest<PaddleListResponse<PaddleCustomer>>(`/customers?${params.toString()}`)

  return response.data[0]?.id ?? null
}

async function getSubscriptionById(subscriptionId: string): Promise<PaddleSubscription | null> {
  try {
    const response = await paddleRequest<{ data: PaddleSubscription }>(`/subscriptions/${subscriptionId}`)
    return response.data
  } catch (error) {
    console.warn('Stored Paddle subscription lookup failed:', error)
    return null
  }
}

export async function findSubscriptionForUser(user: {
  id: string
  email: string
  paddleSubscriptionId: string | null
}): Promise<PaddleSubscription | null> {
  if (user.paddleSubscriptionId) {
    const storedSubscription = await getSubscriptionById(user.paddleSubscriptionId)
    if (storedSubscription) {
      return storedSubscription
    }
  }

  const customerId = await findCustomerIdByEmail(user.email)
  if (!customerId) {
    return null
  }

  const params = new URLSearchParams({
    customer_id: customerId,
    status: SUBSCRIPTION_STATUSES.join(','),
    per_page: '50',
  })

  if (PRO_PRICE_IDS.length > 0) {
    params.set('price_id', PRO_PRICE_IDS.join(','))
  }

  const response = await paddleRequest<PaddleListResponse<PaddleSubscription>>(`/subscriptions?${params.toString()}`)
  const exactMatch = response.data.find((subscription) => subscription.custom_data?.userId === user.id)

  if (exactMatch) {
    return exactMatch
  }

  if (response.data.length === 1) {
    return response.data[0]
  }

  return response.data.find((subscription) => subscription.status === 'active') ?? response.data[0] ?? null
}

/** Stops billing at once, for accounts that are being deleted. Throws if billing could not be stopped. */
export async function cancelSubscriptionNow(user: { id: string; email: string; paddleSubscriptionId: string | null }) {
  const subscription = await findSubscriptionForUser(user)
  if (!subscription) {
    if (user.paddleSubscriptionId) throw new Error('Stored Paddle subscription was not found')
    return
  }
  if (subscription.status === 'canceled') return
  await paddleRequest(`/subscriptions/${subscription.id}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ effective_from: 'immediately' }),
  })
}
