'use client'

import { useState, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, CalendarDays, Crown, Lock, RotateCw } from 'lucide-react'
import type { CheckoutEventsData } from '@paddle/paddle-js'
import AuthModal from '@/components/AuthModal'
import { useI18n } from '@/components/I18nProvider'
import { homeHref } from '@/lib/homeNavigation'
import { hasActiveProAccess, hasLifetimeAccess } from '@/lib/proAccess'
import { holidayPrices, proPricing, type ProPlan } from '@/lib/proPricing'
import { useAuthStore } from '@/store/useAuthStore'
import { usePaddleCheckout } from './usePaddleCheckout'
import styles from './purchase.module.css'

interface PurchaseProps {
  plan: ProPlan
  holiday: boolean
  backHref: string
}

export default function Purchase({ plan, holiday, backHref }: PurchaseProps) {
  const { user, isLoading, token } = useAuthStore()
  const { t: { paywall, purchase: copy }, language } = useI18n()
  const [authOpen, setAuthOpen] = useState(false)

  return (
    <main className={`garden-page ${styles.page}`} lang={language} data-no-translate>
      <div className={styles.wrap}>
        <header className={`community-panel ${styles.header}`}>
          <Link href={backHref} replace><ArrowLeft size={17} aria-hidden />{copy.back}</Link>
          <span><Lock size={14} aria-hidden />{paywall.secure}</span>
        </header>

        {isLoading ? <CheckoutLayout plan={plan} /> :
          !token || !user || user.isAnonymous ? (
            <Status title={copy.signIn}>
              <button type="button" className="community-button community-button-primary" onClick={() => setAuthOpen(true)}>
                {copy.account}<ArrowRight size={16} aria-hidden />
              </button>
              <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
            </Status>
          ) : (plan === 'lifetime' ? hasLifetimeAccess(user) : hasActiveProAccess(user)) ? <Active /> : (
            <Checkout key={`${user.id}-${plan}-${holiday}-${language}`} plan={plan} holiday={holiday}
              token={token} userId={user.id} email={user.email} />
          )}
      </div>
    </main>
  )
}

function Checkout(props: Pick<PurchaseProps, 'plan' | 'holiday'> & { token: string; userId: string; email: string }) {
  const { t: { purchase: copy, paywall, billing }, language } = useI18n()
  const { state, retry } = usePaddleCheckout({ ...props, language })

  if (state.status === 'active') return <Active />
  if (state.status === 'activating') return <Status busy title={copy.activating} />
  if (state.status === 'expired') return (
    <Status title={copy.expired}>
      <Link className="community-button" href="/pricing" replace>{paywall.choosePlan}</Link>
    </Status>
  )
  if (state.status === 'past_due' || state.status === 'settled') return (
    <Status title={state.status === 'settled' ? billing.settledHelp : copy.pastDue}>
      <Link className="community-button community-button-primary" href="/settings#subscription">
        {copy.openSettings}<ArrowRight size={16} aria-hidden />
      </Link>
    </Status>
  )
  if (state.status === 'pending' || state.status === 'error' || state.status === 'unavailable') return (
    <Status title={state.status === 'pending' ? copy.pending : state.status === 'unavailable' ? paywall.checkoutUnavailable : paywall.checkoutError}>
      <button className="community-button" type="button" onClick={retry}>
        <RotateCw size={16} aria-hidden />{state.status === 'pending' ? copy.check : copy.retry}
      </button>
    </Status>
  )

  return <CheckoutLayout plan={props.plan} ready={state.status === 'ready' ? state : undefined} />
}

function CheckoutLayout({ plan, ready }: { plan: ProPlan; ready?: { data: CheckoutEventsData; sale: boolean } }) {
  const { t: { purchase: copy, paywall } } = useI18n()

  return (
    <div className={styles.columns}>
      <aside className={styles.summary} aria-label={copy.summary} aria-busy={!ready}>
        <div className={`community-panel ${styles.receipt}`}>
          <div className={styles.plan}>
            <Crown className={styles.emblem} strokeWidth={1.6} aria-hidden />
            <div>
              <h1>Pomo Cowork <span>Pro</span></h1>
              <p>{plan === 'lifetime' ? paywall.holiday.lifetime : plan === 'yearly' ? copy.yearly : paywall.monthlyBilling}</p>
            </div>
          </div>
          {ready ? <Totals {...ready} plan={plan} /> : <TotalsSkeleton plan={plan} />}
        </div>
        <footer className={`community-panel ${styles.links}`}>
          <Link href="/terms" target="_blank">{paywall.terms}</Link>
          <Link href="/privacy" target="_blank">{paywall.privacyPolicy}</Link>
          <Link href="/refund" target="_blank">{copy.refund}</Link>
        </footer>
      </aside>

      <section className={`community-panel ${styles.payment}`} aria-labelledby="payment-title" aria-busy={!ready}>
        <h2 id="payment-title">{copy.payment}</h2>
        {!ready && <PaymentSkeleton />}
        <div className="pomo-checkout" aria-hidden={!ready} />
      </section>
    </div>
  )
}

function Skeleton({ width = '100%', height = 13 }: { width?: string; height?: number }) {
  return <span className={`personal-skeleton-line ${styles.skeleton}`} style={{ width, height }} aria-hidden />
}

function TotalsSkeleton({ plan }: { plan: ProPlan }) {
  return (
    <div className={styles.breakdown} aria-hidden>
      <dl>
        <div><dt><Skeleton width="6em" /></dt><dd><Skeleton width="4em" /></dd></div>
        <div><dt><Skeleton width="3em" /></dt><dd><Skeleton width="3em" /></dd></div>
        <div className={styles.total}>
          <dt><Skeleton width="6em" height={16} /></dt>
          <dd><Skeleton width="4em" height={24} /></dd>
        </div>
      </dl>
      <div className={`${styles.renewal} ${styles.notes}`}>
        {plan !== 'lifetime' && <Skeleton width="85%" />}
        <Skeleton width="56%" />
      </div>
    </div>
  )
}

function PaymentSkeleton() {
  return (
    <div className={styles.paymentSkeleton} aria-hidden>
      <Skeleton width="24%" />
      <Skeleton width="62%" height={17} />
      <div className={styles.fields}>
        <Skeleton width="32%" />
        <Skeleton height={44} />
      </div>
      <div className={styles.fields}>
        <Skeleton width="42%" />
        <Skeleton height={44} />
        <div className={styles.split}>
          <Skeleton height={44} />
          <Skeleton height={44} />
        </div>
      </div>
      <Skeleton height={48} />
      <div className={styles.notes}>
        <Skeleton height={10} />
        <Skeleton width="72%" height={10} />
      </div>
    </div>
  )
}

function Totals({ data, sale, plan }: { data: CheckoutEventsData; sale: boolean; plan: ProPlan }) {
  const { language, t: { purchase: copy, paywall } } = useI18n()
  const { totals: today, currency_code: currency } = data
  const item = data.items[0]
  const trial = item.trial_period
  const recurring = data.recurring_totals ?? item.recurring_totals
  const money = new Intl.NumberFormat(language, { style: 'currency', currency })
  const duration = trial && new Intl.NumberFormat(language, {
    style: 'unit', unit: trial.interval, unitDisplay: 'long',
  }).format(trial.frequency)
  const freeTrial = !!duration && today.total === 0
  const firstPayment = freeTrial ? recurring : undefined
  const totals = firstPayment ?? today
  const yearly = item.billing_cycle ? item.billing_cycle.interval === 'year' : plan === 'yearly'
  const cadence = yearly ? paywall.holiday.perYear : paywall.holiday.perMonth
  const savings = paywall.save.replace('{percent}', String(holidayPrices[plan].percent))
  const showSaleInDiscount = sale && firstPayment && totals.discount > 0
  // The holiday discount only applies to the first paid period.
  const renewalPrice = sale && firstPayment && currency === 'USD'
    ? proPricing[plan]
    : recurring && money.format(recurring.total)

  return (
    <div className={styles.breakdown} aria-live="polite" aria-atomic="true">
      {duration && !freeTrial && <p className={styles.trial}>
        <CalendarDays size={16} aria-hidden />
        {copy.trial.replace('{duration}', duration)}
      </p>}
      {sale && !showSaleInDiscount && <p className={styles.sale}>
        {paywall.holiday[plan]} · {holidayPrices[plan].price} · {savings}
      </p>}
      <dl>
        <div><dt>{copy.subtotal}</dt><dd>{money.format(totals.subtotal)}</dd></div>
        {totals.discount > 0 && <div className={styles.saving}>
          <dt>{showSaleInDiscount ? `${paywall.holiday[plan]} · ${savings}` : copy.discount}</dt>
          <dd>−{money.format(totals.discount)}</dd>
        </div>}
        <div><dt>{copy.tax}</dt><dd>{money.format(totals.tax)}</dd></div>
        <div className={styles.total}>
          <dt>{firstPayment ? copy.afterTrial : copy.today}</dt>
          <dd><small>{currency}</small> {money.format(totals.total)}</dd>
        </div>
      </dl>
      {freeTrial && <p className={styles.freeTrial}>
        <CalendarDays size={16} aria-hidden />
        <span><strong>{copy.freeTrial.replace('{duration}', duration)}</strong> {copy.noCharge}</span>
      </p>}
      <p className={styles.renewal}>
        {plan === 'lifetime' ? paywall.oneTime : <>
          {renewalPrice && <strong>{paywall.holiday.renews.replace('{price}', renewalPrice + cadence)} </strong>}
          {paywall.cancel}
        </>}
      </p>
    </div>
  )
}

function Status({ title, busy, children }: { title: string; busy?: boolean; children?: ReactNode }) {
  return (
    <section className={`community-panel ${styles.status}`}>
      <Crown className={styles.emblem} strokeWidth={1.6} aria-hidden />
      {busy ? (
        <div className={styles.activation} role="status" aria-label={title}>
          <Skeleton height={26} />
          <Skeleton width="70%" height={44} />
        </div>
      ) : <h1 role="status">{title}</h1>}
      {children}
    </section>
  )
}

function Confetti() {
  return (
    <div className={styles.confetti} aria-hidden="true">
      {Array.from({ length: 48 }, (_, i) => (
        <i key={i} style={{
          left: `${2 + (i * 37) % 97}%`,
          top: `${16 + (i * 43) % 104}px`,
          rotate: `${(i * 67) % 180}deg`,
          '--drift': `${(i * 29) % 81 - 40}px`,
          animationDelay: `${(i * 137) % 900}ms`,
          animationDuration: `${1600 + (i * 173) % 1100}ms`,
        } as CSSProperties} />
      ))}
    </div>
  )
}

function Active() {
  const { t: { purchase: copy }, language } = useI18n()
  return (
    <section className={`community-panel ${styles.status} ${styles.celebration}`}>
      <Confetti />
      <div className={styles.medallion} aria-hidden="true">
        <Crown size={46} strokeWidth={1.7} />
      </div>
      <div role="status">
        <h1>{copy.congratulations}</h1>
        <p>{copy.active}</p>
      </div>
      <Link className="community-button community-button-primary" href={homeHref(language)} replace>
        {copy.timer}<ArrowRight size={16} aria-hidden />
      </Link>
    </section>
  )
}
