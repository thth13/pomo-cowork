'use client'

import { ArrowRight, BarChart3, CalendarCheck, Heart, Image as ImageIcon, Loader2, Lock, Timer, Users } from 'lucide-react'
import { createPortal, flushSync } from 'react-dom'
import CommunityDialog from '@/components/CommunityDialog'
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { initializePaddle, Paddle, CheckoutEventNames, Environments } from '@paddle/paddle-js'
import { useAuthStore } from '@/store/useAuthStore'
import AuthModal from '@/components/AuthModal'
import { useI18n } from '@/components/I18nProvider'
import { logPaywallEvent } from '@/lib/paywallEvents'
import { hasActiveProAccess } from '@/lib/proAccess'
import { proPricing } from '@/lib/proPricing'
import { premiumAmbientIds } from '@/lib/premiumAmbientSounds'

interface PaywallModalProps {
  onClose: () => void
  trackOpen?: boolean
  description?: string
  feature?: 'statistics' | 'rooms' | 'appearance' | 'sounds' | 'notes' | 'tracker'
}

export const PaywallModal = ({ onClose, trackOpen = true, description, feature }: PaywallModalProps) => {
  const [selectedPlan, setSelectedPlan] = useState<'monthly' | 'yearly'>('yearly')
  const [paddle, setPaddle] = useState<Paddle | undefined>()
  const [isProcessing, setIsProcessing] = useState(false)
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false)
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false)
  const planGroupId = useId()
  const [activationError, setActivationError] = useState<string | null>(null)
  const { isAuthenticated, token, checkAuth, user } = useAuthStore()
  const { language, t: { paywall: copy } } = useI18n()
  const paywallTranslationsRef = useRef(copy)
  const hasLoggedOpen = useRef(false)
  paywallTranslationsRef.current = copy
  const needsAccount = !isAuthenticated || Boolean(user?.isAnonymous)
  const showSpinner = isProcessing || (!needsAccount && !paddle && !activationError)
  const renewal = selectedPlan === 'yearly' ? copy.yearlyRenewal : copy.monthlyRenewal

  useEffect(() => {
    if (!trackOpen || hasLoggedOpen.current) return
    hasLoggedOpen.current = true
    void logPaywallEvent('paywall_open')
  }, [trackOpen])

  const features = [
    { icon: BarChart3, title: copy.insights, detail: copy.insightsDetail },
    { icon: CalendarCheck, title: copy.routines, detail: copy.routinesDetail },
    { icon: ImageIcon, title: copy.workspace, detail: copy.workspaceDetail.replace('{count}', String(premiumAmbientIds.length)) },
    { icon: Users, title: copy.createPrivateRooms, detail: copy.roomsDetail },
    { icon: Timer, title: copy.tracking, detail: copy.trackingDetail },
  ]

  const activateTransaction = async (transactionId: string, authToken: string) => {
    const response = await fetch('/api/paddle/activate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ transactionId }),
    })

    if (!response.ok) {
      const data = await response.json().catch(() => ({ error: 'Activation failed' }))
      throw new Error(data.error ?? 'Activation failed')
    }

    await checkAuth()
  }

  useEffect(() => {
    const clientToken = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN
    if (!clientToken) {
      setActivationError(paywallTranslationsRef.current.checkoutUnavailable)
      return
    }
    initializePaddle({
      environment: (process.env.NEXT_PUBLIC_PADDLE_ENV as Environments) ?? 'sandbox',
      token: clientToken,
      eventCallback(event) {
        if (event.name === CheckoutEventNames.CHECKOUT_CLOSED) {
          setIsCheckoutOpen(false)
        }
        if (event.name === CheckoutEventNames.CHECKOUT_COMPLETED) {
          const transactionId = (event.data as { transaction_id?: string } | undefined)?.transaction_id
          const authToken = useAuthStore.getState().token ?? (typeof window !== 'undefined' ? localStorage.getItem('token') : null)
          if (transactionId && authToken) {
            setIsProcessing(true)
            setActivationError(null)
            activateTransaction(transactionId, authToken)
              .then(() => onClose())
              .catch(error => {
                console.error('Paddle activation error:', error)
                setActivationError(paywallTranslationsRef.current.activationPending)
              })
              .finally(() => setIsProcessing(false))
          } else {
            setActivationError(paywallTranslationsRef.current.activationMissing)
          }
        }
      },
    }).then(instance => {
      if (instance) setPaddle(instance)
      else setActivationError(paywallTranslationsRef.current.checkoutUnavailable)
    }).catch(() => {
      setActivationError(paywallTranslationsRef.current.checkoutUnavailable)
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleCheckout = async () => {
    void logPaywallEvent('paywall_checkout_click', selectedPlan)
    if (needsAccount) {
      setIsAuthModalOpen(true)
      return
    }
    if (!paddle || isProcessing) return
    setIsProcessing(true)
    setActivationError(null)
    try {
      const authToken = token ?? (typeof window !== 'undefined' ? localStorage.getItem('token') : null)
      const planId = selectedPlan === 'yearly' ? 'pro-yearly' : 'pro-monthly'
      const res = await fetch('/api/paddle/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ planId }),
      })
      const data = await res.json()
      if (!res.ok || !data.transactionId) throw new Error(data.error ?? 'Checkout failed')
      // Release the native dialog's top layer before Paddle mounts its overlay.
      flushSync(() => setIsCheckoutOpen(true))
      paddle.Checkout.open({
        settings: { locale: language },
        transactionId: data.transactionId,
        customer: user?.email ? { email: user.email } : undefined,
      })
    } catch (err) {
      console.error('Paddle checkout error:', err)
      setIsCheckoutOpen(false)
      setActivationError(copy.checkoutError)
    } finally {
      setIsProcessing(false)
    }
  }

  return (
    <>
      <CommunityDialog
        open={!isAuthModalOpen && !isCheckoutOpen}
        variant="upgrade-pro"
        className="pro-offer"
        title={copy.trialTitle}
        description={description ?? copy.intro[feature ?? 'default']}
        busy={isProcessing}
        dismissOnBackdrop
        onClose={onClose}
      >
        <div className="paywall-columns">
          <div className="paywall-purchase">
            <fieldset className="paywall-plans" disabled={isProcessing}>
              <legend>{copy.choosePlan}</legend>
              {(['yearly', 'monthly'] as const).map(plan => (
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
                      {plan === 'yearly' ? copy.yearlyPlan : copy.monthlyPlan}
                      {plan === 'yearly' && <span className="paywall-saving">{copy.save.replace('{percent}', String(proPricing.yearlySavingsPercent))}</span>}
                    </span>
                    <span className="paywall-billing">
                      {plan === 'yearly' ? copy.yearlyBilling.replace('{price}', proPricing.yearly) : copy.monthlyBilling}
                    </span>
                  </span>
                  <span className="paywall-price">
                    <strong>{plan === 'yearly' ? proPricing.yearlyPerMonth : proPricing.monthly}</strong>{copy.perMonth}
                  </span>
                </label>
              ))}
            </fieldset>

            <p className="paywall-renewal" id={`${planGroupId}-renewal`} aria-live="polite" aria-atomic="true">
              {renewal.replace('{price}', proPricing[selectedPlan])}{' '}<strong>{copy.cancel}</strong>
            </p>
            <button
              type="button"
              onClick={handleCheckout}
              disabled={isProcessing || (!needsAccount && !paddle)}
              aria-busy={showSpinner}
              aria-describedby={`${planGroupId}-renewal`}
              className="community-button community-button-primary paywall-checkout"
            >
              <span>{showSpinner ? copy.loading : needsAccount ? copy.register : copy.checkout}</span>
              {showSpinner ? <Loader2 size={18} className="paywall-spinner" aria-hidden="true" /> : <ArrowRight size={18} aria-hidden="true" />}
            </button>

            {activationError && <p className="paywall-error" role="alert">{activationError}</p>}

            <p className="paywall-secure"><Lock size={13} aria-hidden="true" />{copy.secure}</p>
            <p className="paywall-terms">
              {copy.eligibility}{' '}{copy.agreePrefix}{' '}
              <Link href="/terms">{copy.terms}</Link>{' '}
              {copy.and}{' '}
              <Link href="/privacy">{copy.privacyPolicy}</Link>.
            </p>
          </div>

          <section className="paywall-features" aria-labelledby={`${planGroupId}-features`}>
            <h3 id={`${planGroupId}-features`}>{copy.includedInBothPlans}</h3>
            <ul>
              {features.map(({ title, detail, icon: Icon }) => (
                <li key={title}>
                  <span className="paywall-feature-icon" aria-hidden="true"><Icon size={19} strokeWidth={1.8} /></span>
                  <div><strong>{title}</strong><p>{detail}</p></div>
                </li>
              ))}
            </ul>
            <p className="paywall-support"><Heart size={15} aria-hidden="true" />{copy.supportProject}</p>
          </section>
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
