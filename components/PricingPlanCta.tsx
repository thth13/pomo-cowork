'use client'

import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useHolidaySale, markHolidaySeen } from '@/hooks/useHolidaySale'
import { usePlanUpgrade } from '@/hooks/usePlanUpgrade'
import { hasActiveProAccess } from '@/lib/proAccess'
import { holidayPrices, planFromId, proPricing, type ProPlan, type ProPlanId } from '@/lib/proPricing'
import { useState } from 'react'
import AuthModal from '@/components/AuthModal'
import { useAuthStore } from '@/store/useAuthStore'

const ChangePlanDialog = dynamic(() => import('./ChangePlanDialog'))
const PaywallModal = dynamic(() => import('./PaywallModal').then(module => module.PaywallModal))

interface PricingPlanCtaProps {
  planId: 'free' | ProPlanId
  ctaLabel: string
  ctaHref: string
  highlighted?: boolean
  children: React.ReactNode
}

export default function PricingPlanCta(props: PricingPlanCtaProps) {
  const { planId, ctaLabel, children } = props
  const { user, isLoading } = useAuthStore()
  const sale = useHolidaySale()
  const [paywallOpen, setPaywallOpen] = useState(false)
  const plan = planFromId(planId)
  if (plan && !hasActiveProAccess(user) && (sale || paywallOpen)) {
    return <>
      {sale ? <SalePrice plan={plan} /> : children}
      <button type="button" disabled={isLoading} className="mb-5 w-full rounded-xl bg-red-700 py-2.5 text-sm font-semibold text-white hover:bg-red-800"
        onClick={() => { markHolidaySeen(); setPaywallOpen(true) }}>{ctaLabel}</button>
      {paywallOpen && <PaywallModal initialPlan={plan} onClose={() => setPaywallOpen(false)} />}
    </>
  }

  if (plan && hasActiveProAccess(user) && user?.proExpiresAt) {
    return <MemberPlanCta plan={plan} price={sale && plan === 'lifetime' ? <SalePrice plan={plan} /> : children} status={<StandardPlanCta {...props} />} />
  }

  return <>{children}<StandardPlanCta {...props} /></>
}

function SalePrice({ plan }: { plan: ProPlan }) {
  const { price, percent } = holidayPrices[plan]
  const period = plan === 'yearly' ? 'year' : 'month'
  return <div className="mb-4">
    <p className="text-sm font-semibold text-red-700 dark:text-red-300">Holidays sale · −{percent}%</p>
    <p className="text-slate-900 dark:text-white">
      <s>{proPricing[plan]}</s> <strong className="text-3xl">{price}</strong> {plan === 'lifetime' ? 'once' : `first ${period}`}
    </p>
    <p className="text-sm text-slate-600 dark:text-slate-300">{plan === 'lifetime' ? 'No renewals' : `Then ${proPricing[plan]}/${period}`}</p>
  </div>
}

/** For Pro members: marks the plan they have and offers the longer ones. */
function MemberPlanCta({ plan, price, status }: { plan: ProPlan; price: React.ReactNode; status: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const { data } = usePlanUpgrade()
  const upgrade = plan === 'lifetime' ? 'lifetime' : plan === 'yearly' && data?.quote ? 'yearly' : null
  // Without a known plan, such as granted access, both subscriptions keep the general Pro status.
  const current = !data?.plan || data.plan === plan

  return <>
    {price}
    {upgrade || open ? (
      <button type="button" onClick={() => setOpen(true)}
        className="mb-5 w-full rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800">
        {plan === 'lifetime' ? 'Get lifetime access' : 'Switch to yearly'}
      </button>
    ) : current ? status : (
      <div className="mb-5 w-full rounded-xl border border-slate-200 px-4 py-2.5 text-center text-sm font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300">
        Not your current plan
      </div>
    )}
    {open && <ChangePlanDialog initialPlan={plan === 'lifetime' ? 'lifetime' : 'yearly'} onClose={() => setOpen(false)} />}
  </>
}

function StandardPlanCta({ planId, ctaLabel, ctaHref, highlighted }: PricingPlanCtaProps) {
  const { isAuthenticated, isLoading, user } = useAuthStore()
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false)
  const proExpiresAt = user?.proExpiresAt ? new Date(user.proExpiresAt) : null
  const isProMember = hasActiveProAccess(user)
  const proExpiryLabel = proExpiresAt
    ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(proExpiresAt)
    : null

  if (planId === 'free') {
    return (
      <div className="mb-5 inline-flex w-full items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-700 dark:border-emerald-700/40 dark:bg-emerald-900/20 dark:text-emerald-200">
        {isProMember ? 'Included with Pro' : 'Your plan'}
      </div>
    )
  }

  if (isProMember) {
    return (
      <div className="mb-5 flex w-full flex-col items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-center text-sm font-semibold text-emerald-700 dark:border-emerald-700/40 dark:bg-emerald-900/20 dark:text-emerald-200">
        <span>Pro active</span>
        <span className="mt-1 text-xs font-medium text-emerald-700/80 dark:text-emerald-200/80">
          {proExpiryLabel ? `Active until ${proExpiryLabel}` : 'Lifetime access'}
        </span>
      </div>
    )
  }

  if (isAuthenticated) {
    return (
      <Link
        href={ctaHref}
        className={`mb-5 inline-flex w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
          highlighted
            ? 'bg-gradient-to-r from-red-500 to-amber-500 text-white shadow-lg shadow-red-500/20 hover:from-red-600 hover:to-amber-600'
            : 'border border-slate-200 text-slate-800 hover:border-amber-300 hover:text-slate-900 dark:border-slate-700 dark:text-slate-100 dark:hover:border-amber-600'
        }`}
      >
        {ctaLabel}
      </Link>
    )
  }

  return (
    <>
      <button
        type="button"
        disabled={isLoading}
        onClick={() => setIsAuthModalOpen(true)}
        className={`mb-5 inline-flex w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
          highlighted
            ? 'bg-gradient-to-r from-red-500 to-amber-500 text-white shadow-lg shadow-red-500/20 hover:from-red-600 hover:to-amber-600'
            : 'border border-slate-200 text-slate-800 hover:border-amber-300 hover:text-slate-900 dark:border-slate-700 dark:text-slate-100 dark:hover:border-amber-600'
        } ${isLoading ? 'cursor-not-allowed opacity-60' : ''}`}
      >
        Sign in to purchase
      </button>
      <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />
    </>
  )
}
