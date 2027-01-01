'use client'

import { useState } from 'react'
import { CalendarClock, Minus, Plus, UsersRound } from 'lucide-react'
import { LIMITS } from '@/lib/groups/schedule'
import { defaultPlan, type Plan } from '@/lib/friends/types'
import type { GroupSession } from '@/lib/groups/types'
import friends from '../friends/FocusFriends.module.css'
import SessionPlan from '../friends/SessionPlan'
import { useI18n } from '../I18nProvider'
import { dayName, duration, groupCopy } from './copy'
import { GroupRequestError, planGroup, useHandover, useNow } from './useGroups'
import styles from './groups.module.css'

const MINUTE = 60_000
const STEP = 5 * MINUTE
const DAYS = 14

const midnight = (at: number) => new Date(at).setHours(0, 0, 0, 0)
const dayOf = (at: number, now: number) => Math.round((midnight(at) - midnight(now)) / 86_400_000)
const pad = (value: number) => String(value).padStart(2, '0')

/** The same moment of the day on another day, also when the clocks change in between. */
function onDay(at: number, now: number, day: number) {
  const date = new Date(at)
  const target = new Date(now)
  target.setDate(target.getDate() + day)
  target.setHours(date.getHours(), date.getMinutes(), 0, 0)
  return +target
}

/** What the server accepts, so the steppers stop where a plan would be refused. */
const limits = ({ minutes, breaks, rest }: Plan) => ({
  minutes: [LIMITS.minutes[0], Math.min(LIMITS.minutes[1], Math.floor((LIMITS.total - rest * breaks) / (breaks + 1)))] as const,
  breaks: [0, Math.min(LIMITS.rounds[1] - 1, Math.floor((LIMITS.total - minutes) / (minutes + rest)))] as const,
  rest: [LIMITS.rest[0], breaks ? Math.min(LIMITS.rest[1], Math.floor((LIMITS.total - minutes * (breaks + 1)) / breaks)) : LIMITS.rest[1]] as const,
})

/** Planning a session looks like inviting a friend, with a start time on top. */
export default function PlanForm({ room, onSaving, onCreated }: {
  room?: { id: string }
  onSaving?: (saving: boolean) => void
  onCreated: (session: GroupSession) => void
}) {
  const { language } = useI18n()
  const t = groupCopy[language]
  const handOver = useHandover()
  const now = useNow(0)
  // Others need some time to see the session or open the link, so the first suggestion is not right now.
  const [at, setAt] = useState<number | null>(() => Math.ceil((Date.now() + 15 * MINUTE) / STEP) * STEP)
  const [title, setTitle] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const time = at === null ? '' : `${pad(new Date(at).getHours())}:${pad(new Date(at).getMinutes())}`
  const day = at === null ? 0 : Math.max(0, dayOf(at, now))

  const submit = async (plan: Plan) => {
    if (at === null || at <= Date.now() || at > Date.now() + LIMITS.ahead) return setError(t.invalidTime)
    setSaving(true)
    onSaving?.(true)
    setError('')
    try {
      const session = await planGroup({
        startsAt: at, minutes: plan.minutes, rounds: plan.breaks + 1, rest: plan.rest, title, roomId: room?.id,
      })
      handOver(session)
      onCreated(session)
    } catch (problem) {
      setError(t.errors[problem instanceof GroupRequestError ? problem.code : 'server'])
    } finally {
      setSaving(false)
      onSaving?.(false)
    }
  }
  const change = (next: number | null) => { setAt(next); setError('') }

  return <SessionPlan initial={defaultPlan} busy={saving} limits={limits} onSend={plan => void submit(plan)}
    submit={<><UsersRound size={15} aria-hidden="true" />{saving ? t.creating : t.create}</>}
    footer={error && <p className={styles.problem} role="alert">{error}</p>}>
    <input className={styles.planName} value={title} maxLength={60} aria-label={t.name} placeholder={t.namePlaceholder} disabled={saving}
      autoComplete="off" onChange={event => setTitle(event.target.value)} />
    <div className={`${friends.setting} ${styles.start}`}>
      <span><CalendarClock size={16} aria-hidden="true" />
        <span>{t.when}{at !== null && at > now && at - now < 86_400_000 && <small>{t.inTime(duration(Math.ceil((at - now) / MINUTE) * MINUTE, language))}</small>}</span>
      </span>
      <select aria-label={t.day} value={day} disabled={saving || at === null}
        onChange={event => change(onDay(at!, now, Number(event.target.value)))}>
        {Array.from({ length: DAYS }, (_, index) => <option key={index} value={index}>{dayName(onDay(now, now, index), now, language)}</option>)}
      </select>
      <div className={friends.stepper} role="group" aria-label={t.when}>
        <button type="button" disabled={saving || at === null || at - STEP <= now} aria-label={t.earlier} onClick={() => change(at! - STEP)}><Minus size={15} /></button>
        <input type="time" required value={time} disabled={saving} aria-label={t.when}
          onChange={event => {
            const [hours, minutes] = event.target.value.split(':').map(Number)
            change(event.target.value ? onDay(new Date(now).setHours(hours, minutes, 0, 0), now, day) : null)
          }}
          // A time that has already passed today can only mean tomorrow.
          onBlur={() => { if (at !== null && at <= Date.now()) change(onDay(at, now, 1)) }} />
        <button type="button" disabled={saving || at === null || at + STEP > now + LIMITS.ahead} aria-label={t.later5} onClick={() => change(at! + STEP)}><Plus size={15} /></button>
      </div>
    </div>
  </SessionPlan>
}
