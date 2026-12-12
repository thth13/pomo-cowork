'use client'

import { useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { CalendarDays, RefreshCw } from 'lucide-react'
import { conversionPercent, shiftCalendarDate } from '@/lib/conversionPeriod'
import {
  audiences, DEFAULT_RETENTION_DAYS, MAX_RETENTION_DAYS, retentionDates, retentionPeriod,
  type RetentionAudience, type RetentionMetric, type RetentionRate, type RetentionReport,
} from '@/lib/retention'
import { useAdminData } from './useAdminData'

type AudienceReport = RetentionReport['all']
const audienceNames = { all: 'All profiles', registered: 'Registered', guests: 'Guests' }
const metricLabels = {
  d1: 'D1', d3: 'D3', d7: 'D7', d14: 'D14', d30: 'D30',
  repeat: '2+ days', habit: '3+ days', week2: 'Week 2',
}
const headlineMetrics = [
  ['d1', 'Next day'], ['d7', 'Day 7'], ['d30', 'Day 30'], ['week2', 'Any day in week 2'],
] as const
const cohortMetrics = ['d1', 'd3', 'd7', 'd14', 'd30', 'habit', 'week2'] as const
const number = new Intl.NumberFormat('en-US')
const decimal = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const timestamp = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Kyiv' })
const count = (value: number) => number.format(value)
const rate = ({ returned, eligible }: RetentionRate) => conversionPercent(returned, eligible)
const percent = (value: number | null) => value === null ? '—' : `${decimal.format(value)}%`
const dateRange = (start: string, end: string) => date.formatRange(new Date(start), new Date(end))

function PeriodPicker({ start, end, onApply }: {
  start: string; end: string; onApply: (start: string, end: string) => void
}) {
  const [from, setFrom] = useState(start)
  const [to, setTo] = useState(end)
  const valid = retentionPeriod(from, to)
  const yesterday = retentionDates().end
  return <form noValidate className="admin-data-filters admin-conversion-range retention-range" aria-label="Cohort dates" onSubmit={event => {
    event.preventDefault()
    if (valid) onApply(from, to)
  }}>
    <label>From<input type="date" value={from} max={yesterday} onChange={event => setFrom(event.target.value)} aria-describedby="retention-range-note" /></label>
    <label>Through<input type="date" value={to} min={from} max={yesterday} onChange={event => setTo(event.target.value)} aria-describedby="retention-range-note" /></label>
    <button type="submit" disabled={!valid}>Apply dates</button>
    <p id="retention-range-note" role="status" className="admin-data-note">{valid
      ? 'Includes both dates. Return sessions can occur after the selected period.'
      : `Choose a valid range of up to ${MAX_RETENTION_DAYS} days ending before today in Kyiv.`}</p>
  </form>
}

function Difference({ value, baseline }: { value: RetentionRate; baseline: RetentionRate }) {
  const current = rate(value)
  const previous = rate(baseline)
  if (current === null || previous === null) return <span className="retention-muted">—</span>
  const delta = Math.round((current - previous) * 10) / 10
  const direction = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'
  return <span className={`retention-change retention-${direction}`}>{delta > 0 ? '+' : ''}{decimal.format(delta)} pp</span>
}

function KeyMetrics({ report, period }: { report: AudienceReport; period: RetentionReport['period'] }) {
  const { current, previous } = report
  return <section aria-labelledby="retention-key" className="retention-key">
    <header>
      <h2 id="retention-key">{count(current.people)} first-time focus {current.people === 1 ? 'user' : 'users'}</h2>
      <span>{dateRange(period.start, period.end)}</span>
    </header>
    <div className="admin-metrics">
      {headlineMetrics.map(([key, name]) => {
        const value = current[key]
        const baseline = previous[key]
        const waiting = current.people - value.eligible
        return <article key={key} className={`admin-metric${key === 'd7' ? ' admin-primary-metric' : ''}`}>
          <h3 className="admin-metric-label">{name}<span>{key === 'week2' ? 'D7–13' : metricLabels[key]}</span></h3>
          <strong>{percent(rate(value))}</strong>
          <p>{value.eligible ? `${count(value.returned)} of ${count(value.eligible)} returned` : 'Awaiting full days'}</p>
          <p className="retention-muted">{waiting ? `${count(waiting)} pending` : 'All users eligible'}</p>
          <div className="retention-baseline">
            {value.eligible && baseline.eligible ? <>
              <Difference value={value} baseline={baseline} />
              <span>from {percent(rate(baseline))} ({count(baseline.returned)} / {count(baseline.eligible)})</span>
            </> : <span>No comparison yet</span>}
          </div>
        </article>
      })}
    </div>
    <p className="admin-data-note">Changes in percentage points (pp) vs {dateRange(period.previousStart, period.previousEnd)}. Both periods use the same number of eligible entry dates. Pending users are excluded.</p>
  </section>
}

function ProgressRow({ label, value, base }: { label: string; value: number; base: number }) {
  const share = conversionPercent(value, base)
  return <div className="retention-progress">
    <div><span>{label}</span><span>{count(value)} / {count(base)}<strong>{percent(share)}</strong></span></div>
    <div className="retention-track" aria-hidden="true"><i style={{ width: `${share ?? 0}%` }} /></div>
  </div>
}

function FirstWeek({ report }: { report: AudienceReport }) {
  const { activation, current } = report
  const { profiles, starters, firstTry, activated, pending } = activation
  const { repeat, habit } = current
  return <div className="retention-week">
    <section className="admin-overview-panel" aria-labelledby="retention-activation">
      <div className="admin-panel-heading">
        <h2 id="retention-activation">New profile activation</h2>
        <p>First seven days after profile creation, including the creation day.</p>
      </div>
      <div className="retention-progress-list">
        {profiles ? <>
          <ProgressRow label="Started a focus timer" value={starters} base={profiles} />
          <ProgressRow label="Finished at least one session" value={activated} base={profiles} />
          {starters > 0
            ? <ProgressRow label="Finished on the first try" value={firstTry} base={starters} />
            : <p>No first attempts to measure.</p>}
        </> : <p>{pending ? 'Waiting for the first seven days to finish.' : 'No new profiles in this period.'}</p>}
      </div>
      <p className="retention-footnote">{starters > 0 && `First-try success is measured among starters. ${count(activated - firstTry)} succeeded on a later attempt. `}{count(pending)} profiles pending.</p>
    </section>
    <section className="admin-overview-panel" aria-labelledby="retention-week">
      <div className="admin-panel-heading">
        <h2 id="retention-week">First week of focus</h2>
        <p>Distinct days with a finished session, starting on the first focus day (D0–6).</p>
      </div>
      <div className="retention-progress-list">
        {repeat.eligible ? <>
          <ProgressRow label="Focused on one day only" value={repeat.eligible - repeat.returned} base={repeat.eligible} />
          <ProgressRow label="Focused on 2+ days" value={repeat.returned} base={repeat.eligible} />
          <ProgressRow label="Focused on 3+ days" value={habit.returned} base={habit.eligible} />
        </> : <p>{current.people ? 'Waiting for the first seven days to finish.' : 'No first focus sessions in this period.'}</p>}
      </div>
      <p className="retention-footnote">The 2+ day group includes everyone who reached 3+ days. {count(current.people - repeat.eligible)} users pending.</p>
    </section>
  </div>
}

function WeeklyActivity({ activity, end }: { activity: AudienceReport['activity']; end: string }) {
  const { active, previous, retained, newcomers, reactivated, inactive } = activity
  const change = active - previous
  return <section className="admin-overview-panel" aria-labelledby="retention-active">
    <div className="admin-panel-heading">
      <h2 id="retention-active">Weekly active users</h2>
        <p>{dateRange(shiftCalendarDate(end, -6), end)} vs {dateRange(shiftCalendarDate(end, -13), shiftCalendarDate(end, -7))}. Both weeks are based on the selected end date and include long-time users.</p>
    </div>
    <dl className="retention-active">
      <div><dt>Active this week</dt><dd>{count(active)}<small>{change > 0 ? '+' : ''}{count(change)} vs last week</small></dd></div>
      <div><dt>New</dt><dd>{count(newcomers)}<small>First focus this week</small></dd></div>
      <div><dt>Retained</dt><dd>{count(retained)}<small>{previous ? `${percent(conversionPercent(retained, previous))} of last week’s ${count(previous)}` : 'No users last week'}</small></dd></div>
      <div><dt>Reactivated</dt><dd>{count(reactivated)}<small>Back after missing last week</small></dd></div>
      <div><dt>Inactive this week</dt><dd>{count(inactive)}<small>Focused last week only</small></dd></div>
    </dl>
  </section>
}

function RateCell({ value, heat = false }: { value: RetentionRate; heat?: boolean }) {
  const share = rate(value)
  if (share === null) return <td className="retention-muted">—<span className="sr-only"> No eligible users</span></td>
  const level = share === 0 ? 0 : share < 5 ? 1 : share < 10 ? 2 : share < 20 ? 3 : share < 40 ? 4 : 5
  return <td data-heat={heat ? level : undefined}>
    <strong>{percent(share)}</strong>
    <small>{count(value.returned)} / {count(value.eligible)}</small>
  </td>
}

function Cohorts({ report }: { report: AudienceReport }) {
  const [daily, setDaily] = useState(false)
  const rows = daily ? report.days : report.weeks
  return <section className="admin-overview-panel" aria-labelledby="retention-cohorts">
    <div className="admin-panel-heading retention-table-heading">
      <div>
        <h2 id="retention-cohorts">Retention by first focus date</h2>
        <p>{daily ? 'One row per entry day.' : 'Weeks start on Monday and stop at the period boundaries.'} Cells show returned / eligible. A dash means no eligible users yet.</p>
      </div>
      <div className="admin-data-filters" role="group" aria-label="Group by first focus date">
        <button type="button" aria-pressed={!daily} onClick={() => setDaily(false)}>Weekly</button>
        <button type="button" aria-pressed={daily} onClick={() => setDaily(true)}>Daily</button>
      </div>
    </div>
    <div className="admin-table-scroll retention-table retention-cohorts" role="region" tabIndex={0} aria-label="Focus retention cohorts">
      <table>
        <caption className="sr-only">Users returning on each exact day, on at least three days in week one, and at any point in week two.</caption>
        <thead><tr><th scope="col">First focus</th><th scope="col">Users</th>{cohortMetrics.map(key => <th key={key} scope="col">{metricLabels[key]}</th>)}</tr></thead>
        <tbody>{rows.map(({ start, end, summary }) => <tr key={start}>
          <th scope="row">{dateRange(start, end)}</th>
          <td>{count(summary.people)}</td>
          {cohortMetrics.map(key => <RateCell key={key} value={summary[key]} heat />)}
        </tr>)}</tbody>
      </table>
    </div>
    <div className="retention-legend">
      <span>3+ days in week 1 · Week 2 covers D7–13</span>
      <div aria-label="Retention colour scale">{['0%', '<5%', '5%+', '10%+', '20%+', '40%+'].map((label, index) => <span key={label} data-heat={index}>{label}</span>)}</div>
    </div>
  </section>
}

const features = [
  ['timer', 'Timer only'], ['room', 'Room focus'], ['chat', 'Sent a chat message'], ['project', 'Project focus'],
] as const
const featureMetrics: RetentionMetric[] = ['d1', 'd7', 'd30', 'habit', 'week2']

function FeatureTable({ report }: { report: AudienceReport }) {
  const baseline = report.features.timer.d7
  return <section className="admin-overview-panel" aria-labelledby="retention-features">
    <div className="admin-panel-heading">
      <h2 id="retention-features">What people did on day 0</h2>
      <p>Compare later retention with timer-only users. Room, chat and project groups can overlap. Other differences between users may explain the results.</p>
    </div>
    <div className="admin-table-scroll retention-table" role="region" tabIndex={0} aria-label="Retention by first-day activity">
      <table>
        <caption className="sr-only">Return rates by activity on the first successful focus day</caption>
        <thead><tr>
          <th scope="col">Activity</th><th scope="col">Users</th>
          {featureMetrics.map(key => <th key={key} scope="col">{metricLabels[key]}</th>)}
          <th scope="col">D7 vs timer only</th>
        </tr></thead>
        <tbody>{features.map(([key, name]) => {
          const group = report.features[key]
          return <tr key={key}>
            <th scope="row">{name}</th><td>{count(group.people)}</td>
            {featureMetrics.map(metric => <RateCell key={metric} value={group[metric]} />)}
            <td>{key === 'timer' ? 'Baseline' : <Difference value={group.d7} baseline={baseline} />}
              {group.d7.eligible > 0 && group.d7.eligible < 30 && <small>Small sample</small>}
            </td>
          </tr>
        })}</tbody>
      </table>
    </div>
    <p className="retention-footnote">Timer only means no recorded room focus, project focus or authored chat on D0. Treat comparisons with fewer than 30 eligible users in either group as directional.</p>
  </section>
}

function Method() {
  return <details className="admin-overview-panel retention-method">
    <summary>How these metrics are calculated</summary>
    <dl>
      <dt>Focus and return</dt>
      <dd>Day 0 is the first recorded day with a finished Pomodoro or a completed or manually stopped tracker with positive recorded minutes. Breaks, live timers, cancelled Pomodoros and site visits do not count. Each user counts once per Kyiv completion date.</dd>
      <dt>Dates and eligibility</dt>
      <dd>The filter selects first focus dates. D7 means a new session finished exactly seven calendar days later. Week 2 accepts any finish on days 7–13. Only fully observed windows count, even if a user has already returned. Rates are calculated from people across all eligible dates.</dd>
      <dt>Activation</dt>
      <dd>Activation uses profiles created in the selected period, including those who never started a timer. The first attempt is the earliest saved focus timer. A successful attempt must finish by the end of day 6. Browsers without a profile are excluded.</dd>
      <dt>Guests and registered users</dt>
      <dd>Groups reflect current account status. Upgrading a guest profile keeps its original history and moves it to Registered. Guest profiles on separate browsers can count separately. Deleted records and removed links can change historical results.</dd>
      <dt>First-day activity</dt>
      <dd>Room and project focus require a qualifying session with a saved room or project link. Chat requires a user-written message on D0. Automatic activity posts and simply opening a tool do not count.</dd>
    </dl>
  </details>
}

const presets = [28, DEFAULT_RETENTION_DAYS, 90]

export default function AdminRetention() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const defaults = retentionDates()
  const start = params.get('start') ?? defaults.start
  const end = params.get('end') ?? defaults.end
  const audience = audiences.find(id => id === params.get('audience')) ?? 'all'
  const preset = presets.find(days => end === defaults.end && start === shiftCalendarDate(end, 1 - days))
  const [editing, setEditing] = useState(false)
  const valid = retentionPeriod(start, end)
  const query = new URLSearchParams({ start, end })
  const { data, loading, error, refresh } = useAdminData<RetentionReport & { updatedAt: string }>(
    `/api/admin/retention?${query}`, undefined, !!valid
  )
  const report = data?.[audience]
  const showPicker = editing || !valid
  function navigate(from: string, through: string, group: RetentionAudience) {
    const next = new URLSearchParams({ start: from, end: through })
    if (group !== 'all') next.set('audience', group)
    router.replace(`${pathname}?${next}`, { scroll: false })
  }
  function applyPeriod(from: string, through: string) {
    setEditing(false)
    navigate(from, through, audience)
  }

  return <div className="admin-retention">
    <div className="retention-controls">
      <div className="admin-data-filters" role="group" aria-label="First focus period">
        {presets.map(days => <button key={days} type="button" aria-pressed={!showPicker && days === preset} onClick={() => {
          const range = retentionDates(days)
          applyPeriod(range.start, range.end)
        }}>{days} days</button>)}
        <button type="button" aria-expanded={showPicker} aria-pressed={showPicker || !preset} onClick={() => setEditing(!editing)}>
          <CalendarDays size={15} aria-hidden="true" />Custom
        </button>
      </div>
      <div className="admin-data-filters retention-refresh">
        <span className="admin-data-note" role="status">{loading ? 'Loading retention…' : data ? `Updated ${timestamp.format(new Date(data.updatedAt))} · Kyiv` : ''}</span>
        <button type="button" onClick={refresh} disabled={loading || !valid}><RefreshCw size={15} aria-hidden="true" />Refresh</button>
      </div>
    </div>
    {showPicker && <PeriodPicker key={`${start}:${end}`} start={start} end={end} onApply={applyPeriod} />}
    {error && <p role="alert" className="admin-data-error">{error} Use Refresh to try again.</p>}
    {loading && <div className="admin-loading" aria-hidden="true">Calculating focus cohorts…</div>}
    {data && report && <>
      <div className="retention-audiences" role="group" aria-label="Filter by current profile status">
        {audiences.map(id => <button type="button" key={id} onClick={() => navigate(start, end, id)} aria-pressed={id === audience}>
          <span>{audienceNames[id]}</span>
          <span>{count(data[id].current.people)} {data[id].current.people === 1 ? 'user' : 'users'} · D7 {percent(rate(data[id].current.d7))}</span>
        </button>)}
      </div>
      <p className="admin-data-note retention-scope">Current profile status · Day 0 is the first finished focus session. Returns count through {date.format(new Date(data.period.through))}, Kyiv time.</p>
      <div className="retention-results">
        {report.current.people > 0
          ? <KeyMetrics report={report} period={data.period} />
          : <p className="admin-overview-panel admin-data-state" role="status">No first focus sessions for this group during {dateRange(start, end)}. Choose another group or a wider range.</p>}
        <FirstWeek report={report} />
        {report.current.people > 0 && <>
          <Cohorts report={report} />
          <FeatureTable report={report} />
        </>}
        <WeeklyActivity activity={report.activity} end={data.period.end} />
        <Method />
      </div>
    </>}
  </div>
}
