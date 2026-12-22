import type { Metadata } from 'next'
import { planFromId } from '@/lib/proPricing'
import Purchase from './Purchase'

export const metadata: Metadata = {
  title: 'Checkout · Pomo Cowork Pro',
  robots: { index: false, follow: false },
}

export default function PurchasePage({ searchParams }: {
  searchParams: Record<string, string | string[] | undefined>
}) {
  const plan = planFromId(searchParams.plan) ?? 'yearly'
  const from = searchParams.from
  const backHref = typeof from === 'string' && /^\/(?!\/)[\w/@.-]*$/.test(from) && from !== '/purchase'
    ? from : '/pricing'

  return <Purchase plan={plan} holiday={searchParams.holiday === '1'} backHref={backHref} />
}
