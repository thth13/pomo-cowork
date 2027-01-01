import { useState, type ReactNode } from 'react'
import { Coffee, Minus, Plus, Repeat, Send, Timer } from 'lucide-react'
import { useI18n } from '../I18nProvider'
import type { Plan } from '@/lib/friends/types'
import { copy, formatMinutes } from './friends'
import styles from './FocusFriends.module.css'

function Stepper({ label, value, min, max, onChange, disabled = false, unit = '' }: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  disabled?: boolean
  unit?: string
}) {
  const { language } = useI18n()
  const t = copy[language]
  const [text, setText] = useState<string | null>(null)
  function step(delta: number) {
    setText(null)
    onChange(value + delta)
  }
  return <div className={styles.stepper} role="group" aria-label={label}>
    <button type="button" disabled={disabled || value <= min} aria-label={`${t.decrease} · ${label}`}
      onClick={() => step(-1)}><Minus size={15} /></button>
    <label>
      <input type="number" inputMode="numeric" min={min} max={max} required disabled={disabled}
        aria-label={unit ? `${label} (${unit})` : label} value={text ?? value}
        onFocus={event => event.currentTarget.select()}
        onChange={event => {
          const input = event.currentTarget
          setText(input.value)
          if (input.validity.valid) onChange(input.valueAsNumber)
        }}
        onBlur={event => { if (event.currentTarget.validity.valid) setText(null) }} />
      {unit && <span>{unit}</span>}
    </label>
    <button type="button" disabled={disabled || value >= max} aria-label={`${t.increase} · ${label}`}
      onClick={() => step(1)}><Plus size={15} /></button>
  </div>
}

export function PlanSummary({ plan, details = false }: { plan: Plan; details?: boolean }) {
  const { language } = useI18n()
  const t = copy[language]
  const { minutes, breaks, rest } = plan
  const total = minutes * (breaks + 1) + rest * breaks
  return <div className={styles.planSummary}>
    <div className={styles.planTotal}>
      <span>{t.duration}</span>
      <strong aria-live="polite">{formatMinutes(total, language)}</strong>
    </div>
    <div className={styles.timeline} aria-hidden="true">
      {Array.from({ length: breaks * 2 + 1 }, (_, i) =>
        <span key={i} style={{ flexGrow: i % 2 ? rest : minutes }} />)}
    </div>
    {details && <div className={styles.planDetails}>
      <span>{t.focus} · {breaks + 1} × {minutes} {t.minutes}</span>
      {breaks > 0 && <span>{t.breaks} · {breaks} × {rest} {t.minutes}</span>}
    </div>}
  </div>
}

type Limits = Record<keyof Plan, readonly [min: number, max: number]>
const friendLimits = (): Limits => ({ minutes: [1, 180], breaks: [0, 8], rest: [1, 60] })

/** Shared by Focus Friends and group sessions, which add a start time. */
export default function SessionPlan({ initial, busy, onSend, limits = friendLimits, submit, footer, children }: {
  initial: Plan
  busy: boolean
  onSend: (plan: Plan) => void
  limits?: (plan: Plan) => Limits
  submit?: ReactNode
  footer?: ReactNode
  children?: ReactNode
}) {
  const { language } = useI18n()
  const t = copy[language]
  const [plan, setPlan] = useState(initial)
  const range = limits(plan)
  return <form className={styles.plan} onSubmit={event => {
    event.preventDefault()
    if (!busy) onSend(plan)
  }}>
    <PlanSummary plan={plan} />
    {children}
    <div className={styles.setting}>
      <span><Timer className={styles.focusIcon} size={16} aria-hidden="true" />
        <span>{t.focus}{plan.breaks > 0 && <small> × {plan.breaks + 1}</small>}</span>
      </span>
      <Stepper label={t.focus} value={plan.minutes} min={range.minutes[0]} max={range.minutes[1]} unit={t.minutes}
        onChange={minutes => setPlan({ ...plan, minutes })} />
    </div>
    <div className={styles.setting}>
      <span><Repeat size={16} aria-hidden="true" />{t.breaks}</span>
      <Stepper label={t.breaks} value={plan.breaks} min={range.breaks[0]} max={range.breaks[1]}
        onChange={breaks => setPlan({ ...plan, breaks })} />
    </div>
    <div className={styles.setting} data-disabled={!plan.breaks}>
      <span><Coffee className={styles.breakIcon} size={16} aria-hidden="true" />{t.restTime}</span>
      <Stepper label={t.restTime} value={plan.rest} min={range.rest[0]} max={range.rest[1]} unit={t.minutes} disabled={!plan.breaks}
        onChange={rest => setPlan({ ...plan, rest })} />
    </div>
    {footer}
    <button type="submit" className={styles.primary} disabled={busy} aria-busy={busy}>{submit ?? <><Send size={15} />{t.send}</>}</button>
  </form>
}
