'use client'

import { ArrowRight, Lock } from 'lucide-react'
import { createPortal } from 'react-dom'
import CommunityDialog from '@/components/CommunityDialog'
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuthStore } from '@/store/useAuthStore'
import AuthModal from '@/components/AuthModal'
import { useI18n } from '@/components/I18nProvider'
import { logPaywallEvent } from '@/lib/paywallEvents'
import { hasActiveProAccess } from '@/lib/proAccess'
import { useHolidaySale } from '@/hooks/useHolidaySale'
import { holidayPrices, proPlans, proPricing, type ProPlan } from '@/lib/proPricing'
import PaywallFeatures from './PaywallFeatures'
import PaymentFailedDialog from './PaymentFailedDialog'
import { usePaymentState } from '@/hooks/usePaymentState'

interface PaywallModalProps {
  onClose: () => void
  trackOpen?: boolean
  initialPlan?: ProPlan
  description?: string
  feature?: 'statistics' | 'rooms' | 'appearance' | 'sounds' | 'notes' | 'tracker'
}

export const PaywallModal = (props: PaywallModalProps) => {
  const { status } = usePaymentState()
  // Once the overdue payment is settled this closes instead of turning into an offer.
  const blocked = useRef(false)
  if (status === 'past_due' || status === 'active') blocked.current = true
  return blocked.current || status === 'checking'
    ? <PaymentFailedDialog onClose={props.onClose} />
    : <PlansModal {...props} />
}

const PlansModal = ({ onClose, initialPlan = 'yearly', trackOpen = true, description, feature }: PaywallModalProps) => {
  const [selectedPlan, setSelectedPlan] = useState<ProPlan>(initialPlan)
  const sale = useHolidaySale()
  const router = useRouter()
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false)
  const planGroupId = useId()
  const { isAuthenticated, user } = useAuthStore()
  const { t: { paywall: copy } } = useI18n()
  const hasLoggedOpen = useRef(false)
  const needsAccount = !isAuthenticated || Boolean(user?.isAnonymous)
  const lifetime = selectedPlan === 'lifetime'
  const renewal = selectedPlan === 'yearly' ? copy.yearlyRenewal : copy.monthlyRenewal

  useEffect(() => {
    if (!trackOpen || hasLoggedOpen.current) return
    hasLoggedOpen.current = true
    void logPaywallEvent('paywall_open')
  }, [trackOpen])

  const handleCheckout = () => {
    void logPaywallEvent('paywall_checkout_click', selectedPlan)
    if (needsAccount) {
      setIsAuthModalOpen(true)
      return
    }
    const query = new URLSearchParams({ plan: `pro-${selectedPlan}`, from: window.location.pathname })
    if (sale) query.set('holiday', '1')
    onClose()
    router.push(`/purchase?${query}`)
  }

  return (
    <>
      <CommunityDialog
        open={!isAuthModalOpen}
        variant="upgrade-pro"
        className="pro-offer"
        title={lifetime ? copy.title : copy.trialTitle}
        description={description ?? copy.intro[feature ?? 'default']}
        dismissOnBackdrop
        onClose={onClose}
      >
        <div className="paywall-columns">
          <div className="paywall-purchase">
            {sale && <p className="holiday-paywall-banner">{copy.holiday.title} · {copy.holiday.until}</p>}
            <fieldset className="paywall-plans">
              <legend>{copy.choosePlan}</legend>
              {proPlans.map(plan => (
                <label key={plan} className="paywall-plan">
                  <input
                    type="radio"
                    name={planGroupId}
                    value={plan}
                    checked={selectedPlan === plan}
                    onChange={() => setSelectedPlan(plan)}
                  />
                  <span className="paywall-plan-content">
                    <span className="paywall-plan-heading">
                      {plan === 'lifetime' ? copy.holiday.lifetime : plan === 'yearly' ? copy.yearlyPlan : copy.monthlyPlan}
                      {(sale || plan === 'yearly') && <span className="paywall-saving">{copy.save.replace('{percent}', String(sale ? holidayPrices[plan].percent : proPricing.yearlySavingsPercent))}</span>}
                    </span>
                    <span className="paywall-billing">
                      {plan === 'lifetime' ? copy.oneTime : sale ? copy.holiday[plan] : plan === 'yearly' ? copy.yearlyBilling.replace('{price}', proPricing.yearly) : copy.monthlyBilling}
                    </span>
                  </span>
                  <span className="paywall-price">
                    {sale ? <><s>{proPricing[plan]}</s> <strong>{holidayPrices[plan].price}</strong></> :
                      plan === 'lifetime' ? <strong>{proPricing.lifetime}</strong> :
                      <><strong>{plan === 'yearly' ? proPricing.yearlyPerMonth : proPricing.monthly}</strong>{copy.perMonth}</>}
                  </span>
                </label>
              ))}
            </fieldset>

            <p className="paywall-renewal" id={`${planGroupId}-renewal`} aria-live="polite" aria-atomic="true">
              {lifetime ? copy.lifetimeTerms.replace('{price}', sale ? holidayPrices.lifetime.price : proPricing.lifetime) : <>
                {sale ? <>
                  {copy.holiday[selectedPlan]} · {holidayPrices[selectedPlan].price}.{' '}
                  {copy.holiday.renews.replace('{price}', proPricing[selectedPlan] + (selectedPlan === 'yearly' ? copy.holiday.perYear : copy.holiday.perMonth))}
                </> : renewal.replace('{price}', proPricing[selectedPlan])}{' '}
                <strong>{copy.cancel}</strong>
              </>}
            </p>
            <button
              type="button"
              onClick={handleCheckout}
              aria-describedby={`${planGroupId}-renewal`}
              className="community-button community-button-primary paywall-checkout"
            >
              <span>{lifetime ? (needsAccount ? copy.registerLifetime : copy.buyLifetime) : needsAccount ? copy.register : copy.checkout}</span>
              <ArrowRight size={18} aria-hidden="true" />
            </button>

            <p className="paywall-secure"><Lock size={13} aria-hidden="true" />{copy.secure}</p>
            <p className="paywall-terms">
              {!lifetime && copy.eligibility}{' '}{copy.agreePrefix}{' '}
              <Link href="/terms">{copy.terms}</Link>{' '}
              {copy.and}{' '}
              <Link href="/privacy">{copy.privacyPolicy}</Link>.
            </p>
          </div>

          <PaywallFeatures />
        </div>
      </CommunityDialog>

      {isAuthModalOpen && createPortal(
        <AuthModal isOpen initialMode="register" onClose={() => {
          if (hasActiveProAccess(useAuthStore.getState().user)) onClose()
          else setIsAuthModalOpen(false)
        }} />,
        document.body,
      )}
    </>
  )
}
