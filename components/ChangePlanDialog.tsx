'use client'

import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Check, Lock } from 'lucide-react'
import CommunityDialog from '@/components/CommunityDialog'
import { useI18n } from '@/components/I18nProvider'
import { useHolidaySale } from '@/hooks/useHolidaySale'
import { usePlanUpgrade } from '@/hooks/usePlanUpgrade'
import { holidayPrices, proPricing, type ProPlan } from '@/lib/proPricing'
import { useAuthStore } from '@/store/useAuthStore'

/** Plans and prices for someone who already has Pro. New customers get PaywallModal. */
export default function ChangePlanDialog({ onClose, initialPlan }: { onClose: () => void; initialPlan?: 'yearly' | 'lifetime' }) {
  const { language, t: { changePlan: copy, paywall, common } } = useI18n()
  const user = useAuthStore(state => state.user)
  const sale = useHolidaySale()
  const router = useRouter()
  const group = useId()
  const { data, failed, retry, switchToYearly } = usePlanUpgrade()
  const [selection, setSelection] = useState<'yearly' | 'lifetime' | undefined>(initialPlan)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<'done' | 'changed' | 'declined' | 'failed' | null>(null)

  const quote = data?.quote
  const selected = selection === 'lifetime' || !quote ? 'lifetime' : 'yearly'
  const date = (value: string) => new Intl.DateTimeFormat(language, { dateStyle: 'long' }).format(new Date(value))
  const money = (amount: number, currency: string) => {
    const format = new Intl.NumberFormat(language, { style: 'currency', currency })
    return format.format(amount / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2))
  }
  const lifetimePrice = sale ? holidayPrices.lifetime.price : proPricing.lifetime
  const endsAt = user?.proExpiresAt ? date(user.proExpiresAt) : ''
  const note = !data || quote ? null
    : data.canceling ? copy.canceling.replace('{date}', endsAt)
      : !data.plan ? copy.noSubscription.replace('{date}', endsAt)
        : data.plan === 'monthly' ? copy.locked : null

  async function confirm() {
    if (selected === 'lifetime') {
      const query = new URLSearchParams({ plan: 'pro-lifetime', from: window.location.pathname })
      if (sale) query.set('holiday', '1')
      onClose()
      router.push(`/purchase?${query}`)
      return
    }
    if (busy || !quote) return
    setBusy(true)
    setResult(null)
    try {
      setResult(await switchToYearly(quote))
    } catch {
      setResult('failed')
    } finally {
      setBusy(false)
    }
  }

  const available = (plan: ProPlan) => plan === 'lifetime' || (plan === 'yearly' && Boolean(quote))

  return (
    <CommunityDialog open variant="upgrade-pro" className="pro-offer change-plan" busy={busy} dismissOnBackdrop
      title={result === 'done' ? copy.doneTitle : copy.title}
      description={result === 'done' ? undefined : copy.description} onClose={onClose}>
      <div className="paywall-purchase">
        {result === 'done' ? <>
          <p className="change-plan-done" role="status"><Check size={19} aria-hidden="true" />{copy.done.replace('{date}', endsAt)}</p>
          <button type="button" className="community-button community-button-primary paywall-checkout" onClick={onClose}>{common.close}</button>
        </> : !data ? (failed ? <>
          <p role="alert">{copy.loadError}</p>
          <button type="button" className="community-button paywall-retry" onClick={retry}>{copy.retry}</button>
        </> : <p role="status">{copy.loading}</p>) : <>
          <fieldset className="paywall-plans" disabled={busy}>
            <legend>{paywall.choosePlan}</legend>
            {(['monthly', 'yearly', 'lifetime'] as const).map(plan => (
              <label key={plan} className="paywall-plan">
                <input type="radio" name={group} value={plan} disabled={!available(plan)}
                  checked={selected === plan} onChange={() => { setSelection(plan as 'yearly' | 'lifetime'); setResult(null) }} />
                <span className="paywall-plan-content">
                  <span className="paywall-plan-heading">
                    {plan === 'lifetime' ? paywall.holiday.lifetime : plan === 'yearly' ? paywall.yearlyPlan : paywall.monthlyPlan}
                    {data.plan === plan ? <span className="change-plan-current">{copy.current}</span>
                      : plan === 'yearly' ? <span className="paywall-saving">{paywall.save.replace('{percent}', String(proPricing.yearlySavingsPercent))}</span>
                        : plan === 'lifetime' && sale && <span className="paywall-saving">{paywall.save.replace('{percent}', String(holidayPrices.lifetime.percent))}</span>}
                  </span>
                  <span className="paywall-billing">
                    {plan === 'lifetime' ? paywall.oneTime : plan === 'yearly' ? copy.yearlyBilling : paywall.monthlyBilling}
                  </span>
                </span>
                <span className="paywall-price">
                  {plan === 'lifetime' ? <>{sale && <s>{proPricing.lifetime}</s>} <strong>{lifetimePrice}</strong></>
                    : <><strong>{proPricing[plan]}</strong>{plan === 'yearly' ? paywall.holiday.perYear : paywall.holiday.perMonth}</>}
                </span>
              </label>
            ))}
          </fieldset>

          {note && <p className="change-plan-note">{note}</p>}

          <div aria-live="polite" id={`${group}-summary`}>
            {selected === 'yearly' && quote ? <>
              <dl className="change-plan-totals">
                <div><dt>{copy.yearPrice}</dt><dd>{money(quote.price, quote.currency)}</dd></div>
                {quote.credit > 0 && <div><dt>{copy.credit}</dt><dd>−{money(quote.credit, quote.currency)}</dd></div>}
                <div className="change-plan-due">
                  <dt>{quote.trial ? copy.dueAfterTrial.replace('{date}', date(quote.nextBilledAt)) : copy.dueToday}</dt>
                  <dd>{money(quote.due, quote.currency)}</dd>
                </div>
              </dl>
              <p className="paywall-renewal">
                {quote.trial ? copy.trialTerms : copy.yearlyTerms
                  .replace('{date}', date(quote.nextBilledAt)).replace('{price}', money(quote.renewal, quote.currency))}
              </p>
            </> : <p className="paywall-renewal">
              {paywall.lifetimeTerms.replace('{price}', lifetimePrice)}{data.plan && !data.canceling && ` ${copy.lifetimeReplaces}`}
            </p>}
          </div>

          {result && <p role="alert" className="change-plan-error">{copy[result]}</p>}
          <button type="button" className="community-button community-button-primary paywall-checkout" disabled={busy}
            aria-describedby={`${group}-summary`} onClick={() => { void confirm() }}>
            {busy ? copy.saving : selected === 'lifetime' ? paywall.buyLifetime
              : quote?.trial ? copy.confirmTrial : copy.confirm.replace('{price}', quote ? money(quote.due, quote.currency) : '')}
            {!busy && selected === 'lifetime' && <ArrowRight size={18} aria-hidden="true" />}
          </button>
          <p className="paywall-secure"><Lock size={13} aria-hidden="true" />{paywall.secure}</p>
        </>}
      </div>
    </CommunityDialog>
  )
}
