import test from 'node:test'
import assert from 'node:assert/strict'
import { conversionPercent } from './conversionPeriod'
import { retentionDates, retentionPeriod, retentionReport, type RetentionRow } from './retention'

const now = new Date('2026-12-12T10:00:00Z')
const period = retentionPeriod('2026-11-01', '2026-12-11', now)!

function row(day: string, values: Partial<RetentionRow> = {}): RetentionRow {
  return {
    day, people: 1, guest: false, room: false, project: false, chat: false,
    d1: 0, d3: 0, d7: 0, d14: 0, d30: 0, repeat: 0, habit: 0, week2: 0,
    ...values,
  }
}

test('uses complete Kyiv dates across a clock change and validates the maximum range', () => {
  assert.deepEqual(retentionDates(3, new Date('2026-03-29T21:30:00Z')), { start: '2026-03-27', end: '2026-03-29' })
  assert.equal(retentionPeriod('2026-02-29', '2026-03-01', now), null)
  assert.equal(retentionPeriod('2026-12-01', '2026-12-12', now), null)
  assert.equal(retentionPeriod('2026-11-02', '2026-11-01', now), null)
  assert.ok(retentionPeriod(retentionDates(180, now).start, '2026-12-11', now))
  assert.equal(retentionPeriod(retentionDates(181, now).start, '2026-12-11', now), null)
})

test('each metric admits users only after the last day of its own observation window', () => {
  const { all } = retentionReport(period, [
    row('2026-11-11', { d30: 1 }),
    row('2026-11-12'),
    row('2026-11-28', { week2: 1 }),
    row('2026-12-04', { d7: 1, week2: 1 }),
    row('2026-12-05', { repeat: 1, habit: 1 }),
    row('2026-12-06', { repeat: 1, habit: 1 }),
    row('2026-12-11'),
  ], [])
  assert.equal(all.current.people, 7)
  assert.deepEqual(all.current.d30, { returned: 1, eligible: 1 })
  assert.deepEqual(all.current.week2, { returned: 1, eligible: 3 })
  assert.deepEqual(all.current.d7, { returned: 1, eligible: 4 })
  assert.deepEqual(all.current.habit, { returned: 1, eligible: 5 })
  assert.deepEqual(all.current.d1, { returned: 0, eligible: 6 })
  assert.equal(conversionPercent(all.current.d1.returned, all.current.d1.eligible), 0)
  assert.equal(all.days[0].summary.d1.eligible, 0)
})

test('comparison uses the same number of observable days and permits returns after the filter end', () => {
  const range = retentionPeriod('2026-12-01', '2026-12-08', now)!
  assert.equal(range.previousStart, '2026-11-23')
  assert.equal(range.previousEnd, '2026-11-30')
  const { all } = retentionReport(range, [
    row('2026-11-26', { d7: 1 }),
    row('2026-11-27', { d7: 1 }),
    row('2026-12-04', { d7: 1 }),
    row('2026-12-05'),
  ], [])
  assert.deepEqual(all.current.d7, { returned: 1, eligible: 1 })
  assert.deepEqual(all.previous.d7, all.current.d7)
  assert.equal(all.previous.people, 2)
})

test('day-zero segments overlap without double counting people and weeks use weighted totals', () => {
  const report = retentionReport(period, [
    row('2026-11-02', { people: 2, d7: 2, chat: true, project: true, room: true }),
    row('2026-11-03', { people: 8, guest: true }),
    row('2026-11-09', { room: true }),
  ], [
    { guest: true, profiles: 10, starters: 9, firstTry: 7, activated: 8, pending: 2 },
    { guest: false, profiles: 4, starters: 3, firstTry: 2, activated: 3, pending: 0 },
  ])
  const { all, guests, registered } = report
  assert.equal(all.current.people, 11)
  assert.equal(guests.current.people, 8)
  assert.equal(registered.current.people, 3)
  assert.equal(all.features.timer.people, 8)
  assert.equal(all.features.room.people, 3)
  assert.equal(all.features.project.people, 2)
  assert.equal(all.features.chat.people, 2)
  assert.equal(all.weeks[0].start, '2026-11-09')
  assert.deepEqual(all.weeks[1].summary.d7, { returned: 2, eligible: 10 })
  assert.deepEqual(all.activation, { profiles: 14, starters: 12, firstTry: 9, activated: 11, pending: 2 })
  assert.equal(guests.activation.pending, 2)
})

test('no focus completions leaves activation intact and all return rates unavailable', () => {
  const { all } = retentionReport(period, [], [
    { guest: false, profiles: 3, starters: 2, firstTry: 0, activated: 0, pending: 0 },
  ])
  assert.equal(all.activation.starters, 2)
  assert.equal(all.days.length, 0)
  assert.equal(conversionPercent(all.current.d7.returned, all.current.d7.eligible), null)
})

test('weekly active totals include long-time users even when there are no new cohorts', () => {
  const { all, guests, registered } = retentionReport(period, [], [], [
    { guest: false, retained: 3, newcomers: 0, reactivated: 4, inactive: 5 },
    { guest: true, retained: 1, newcomers: 0, reactivated: 2, inactive: 0 },
  ])
  assert.equal(all.current.people, 0)
  assert.equal(all.activity.active, 10)
  assert.equal(all.activity.previous, 9)
  assert.equal(guests.activity.previous, 1)
  assert.equal(registered.activity.active, 7)
})
