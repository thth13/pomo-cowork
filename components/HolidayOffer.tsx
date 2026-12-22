'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Lock } from 'lucide-react'
import { holidayPrices, proPlans, proPricing, type HolidayRenewal, type ProPlan } from '@/lib/proPricing'
import Link from 'next/link'
import PaywallFeatures from './PaywallFeatures'
import { logPaywallEvent } from '@/lib/paywallEvents'
import CommunityDialog from './CommunityDialog'
import { GarlandStrand } from './ChristmasEffects'
import { useI18n } from './I18nProvider'
import styles from './HolidayOffer.module.css'

function HolidayTrim() {
  return (
    <div className={styles.trim} aria-hidden="true">
      <span className={`christmas-garland ${styles.strand}`}><GarlandStrand /></span>
      <span className={`christmas-garland ${styles.strand}`}><GarlandStrand /></span>
      <svg className={styles.ornament} viewBox="0 0 120 60" fill="none">
        <path d="M60 0v19" stroke="#edbc72" strokeWidth="1.5" />
        <path d="M54 24v-5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5" fill="#ffd28a" />
        <circle cx="60" cy="39" r="18" fill="#bd3c36" stroke="#ffda96" strokeWidth="1.5" />
        <circle cx="60" cy="39" r="14" fill="#fff4db" />
        <path d="M60 28v2m11 9h-2m-9 11v-2m-11-9h2" stroke="#b76444" strokeLinecap="round" />
        <path d="M60 33v6l5 3" stroke="#5a322a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M60 22Q40 5 44 21Q46 28 60 22Q80 5 76 21Q74 28 60 22" fill="#398362" stroke="#a3dbad" />
        <circle cx="60" cy="22" r="3" fill="#ffce75" />
        <path fill="currentColor" d="M25 23q1 8 7 9-6 1-7 9-1-8-7-9 6-1 7-9M96 32q1 8 7 9-6 1-7 9-1-8-7-9 6-1 7-9M87 16l1.5 4.5L93 22l-4.5 1.5L87 28l-1.5-4.5L81 22l4.5-1.5z" />
        <circle cx="34" cy="49" r="2" fill="currentColor" />
      </svg>
      <svg className={styles.snow} viewBox="0 0 448 30" preserveAspectRatio="none">
        <path fill="#dce9ef" d="M1 19Q3 5 30 7L417 8Q447 7 447 21Q446 30 437 26C416 17 405 21 376 20S335 17 310 20Q291 24 278 21C251 17 217 21 188 19S145 23 112 20Q84 17 69 22Q60 26 51 23Q32 18 15 25Q0 32 1 19Z" />
        <path fill="#fafdfd" d="M1 18Q5 5 29 6Q52 -2 82 6C108 12 122 3 149 7S200 8 221 6S273 11 301 7Q338 1 356 6C378 11 388 0 417 5Q444 7 447 19Q447 25 438 23C418 15 402 19 379 17S334 15 311 17Q292 21 278 18C252 15 213 18 187 16S141 20 112 17Q84 14 68 19Q60 23 51 20Q32 15 14 22Q0 28 1 18Z" />
      </svg>
    </div>
  )
}

export default function HolidayOffer({ onClose, onSelect, renewal, onClaim }: {
  renewal: HolidayRenewal | null
  onClaim: (plan: HolidayRenewal['plan']) => Promise<'changed' | undefined>
  onClose: () => void
  onSelect: (plan: ProPlan) => void
}) {
  const { language, t } = useI18n()
  const { common, paywall } = t
  const { holiday } = paywall
  const [selection, setSelection] = useState<HolidayRenewal['plan'] | null>(null)
  const choosing = renewal?.trial && !renewal.claimed
  const showUsd = renewal?.currency === 'USD'
  const selected = choosing && selection ? selection : renewal?.plan
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'changed' | 'failed' | null>(null)
  const loggedOpen = useRef(false)
  useEffect(() => {
    if (loggedOpen.current) return
    loggedOpen.current = true
    void logPaywallEvent('holiday_modal_open', renewal?.plan)
  }, [renewal?.plan])

  function close() {
    void logPaywallEvent('holiday_modal_close', renewal?.plan)
    onClose()
  }

  async function claim() {
    if (busy || !renewal || !selected || renewal.claimed) return
    void logPaywallEvent('holiday_claim_click', selected)
    setBusy(true)
    setError(null)
    try {
      if (await onClaim(selected) === 'changed') setError('changed')
    } catch {
      setError('failed')
    } finally {
      setBusy(false)
    }
  }
  return (
    <CommunityDialog open busy={busy} variant="upgrade-pro" className={renewal ? styles.offer : `${styles.offer} ${styles.wide}`}
      title={holiday.title} description={holiday.until} dismissOnBackdrop onClose={close}>
      <HolidayTrim />
      <div className={styles.content}>
        {renewal && selected ? <>
          {choosing ? <>
            <p className={styles.trialIntro}>{holiday.trialChoice}</p>
            <div className={styles.plans} role="group" aria-label={paywall.choosePlan}>
              {(['yearly', 'monthly'] as const).map(plan => (
                <button type="button" key={plan} className={styles.plan} aria-pressed={plan === selected}
                  disabled={busy || error === 'changed'} onClick={() => {
                    setSelection(plan)
                    setError(null)
                    void logPaywallEvent('holiday_plan_click', plan)
                  }}>
                  <span>
                    <b className={styles.label}>{holiday[plan]}</b>
                    <span className={styles.price}>
                      {showUsd && <>
                        <strong>{holidayPrices[plan].price}</strong>
                        <s>{proPricing[plan]}</s>
                      </>}
                      <span className={styles.discount}>−{holidayPrices[plan].percent}%</span>
                    </span>
                    <small>{showUsd
                      ? holiday.renews.replace('{price}', proPricing[plan] + (plan === 'yearly' ? holiday.perYear : holiday.perMonth))
                      : holiday.regularRenewal}</small>
                  </span>
                  <span className={styles.radio}>{plan === selected && <Check size={16} aria-hidden="true" />}</span>
                </button>
              ))}
            </div>
          </> : null}
          <div className={choosing ? styles.firstPayment : styles.renewal}>
            {!choosing && <>
              <div className={styles.label}>
                <b>Pro · {renewal.plan === 'yearly' ? t.paywall.yearlyPlan : t.paywall.monthlyPlan}</b>
                <span className={styles.discount}>−{renewal.claimedPercent ?? holidayPrices[renewal.plan].percent}%</span>
              </div>
              {renewal.trial && showUsd && <strong>{holidayPrices[renewal.plan].price}</strong>}
            </>}
            <small>
              {renewal.trial ? holiday.firstPayment : holiday.next} ·{' '}
              <time dateTime={renewal.nextBilledAt}>
                {new Intl.DateTimeFormat(language, { dateStyle: 'long' }).format(new Date(renewal.nextBilledAt))}
              </time>
            </small>
          </div>
          {!choosing && <p>{renewal.trial ? holiday.trialSaved : renewal.claimed ? holiday.confirmed : holiday.renewal}</p>}
          {renewal.claimed ? <p className={styles.success} role="status"><Check size={19} aria-hidden="true" />{holiday.claimed}</p> :
            <button className={`community-button community-button-primary ${styles.claim}`} type="button" disabled={busy || error === 'changed'} onClick={claim}>
              {busy ? holiday.saving : choosing
                ? holiday.trialConfirm.replace('{plan}', (selected === 'yearly' ? paywall.yearlyPlan : paywall.monthlyPlan).toLocaleLowerCase(language))
                : holiday.claim}
            </button>}
          {error && <p role="alert">{holiday[error]}</p>}
        </> : <>
          <div className={styles.columns}>
            <div className={styles.purchase}>
              <h3>{paywall.choosePlan}</h3>
              <div className={styles.plans}>
                {proPlans.map(plan => {
                  const { price, percent } = holidayPrices[plan]
                  const billing = plan === 'lifetime' ? t.paywall.oneTime
                    : holiday.renews.replace('{price}', proPricing[plan] + (plan === 'yearly' ? holiday.perYear : holiday.perMonth))
                  return (
                    <button key={plan} type="button" className={styles.plan} data-plan={plan} onClick={() => {
                      void logPaywallEvent('holiday_plan_click', plan)
                      onSelect(plan)
                    }}>
                      {plan === 'yearly' && (
                        <span className={`christmas-garland ${styles.planLights}`} aria-hidden="true">
                          <GarlandStrand />
                        </span>
                      )}
                      <span>
                        <b className={styles.label}>{holiday[plan]}</b>
                        <span className={styles.price}>
                          <strong>{price}</strong>
                          <s>{proPricing[plan]}</s>
                          <span className={styles.discount}>−{percent}%</span>
                        </span>
                        <small>{billing}</small>
                      </span>
                      <span className={styles.arrow}><ArrowRight size={18} aria-hidden="true" /></span>
                    </button>
                  )
                })}
              </div>
              <p className={styles.details}><Check size={15} aria-hidden="true" />{holiday.details}</p>
              <p className={styles.secure}><Lock size={13} aria-hidden="true" />{paywall.secure}</p>
            </div>
            <PaywallFeatures />
          </div>
          <p className={styles.terms}>
            {paywall.eligibility} {paywall.agreePrefix}{' '}
            <Link href="/terms">{paywall.terms}</Link> {paywall.and}{' '}
            <Link href="/privacy">{paywall.privacyPolicy}</Link>.
          </p>
        </>}
        <button className={styles.later} type="button" disabled={busy} onClick={close}>{renewal?.claimed || error ? common.close : holiday.later}</button>
      </div>
    </CommunityDialog>
  )
}
