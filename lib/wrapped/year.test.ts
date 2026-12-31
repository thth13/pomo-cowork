import assert from 'node:assert/strict'
import test from 'node:test'
import { constellation } from './constellation'
import { buildYearReport, chaptersFor, starType, quizDays } from './year'
import type { SessionForStats } from '@/lib/sessionStats'

const end = new Date('2027-01-02T00:00:00Z')
const session = (startedAt: string, duration = 25, overrides: Partial<SessionForStats> = {}) =>
  ({ startedAt, duration, type: 'WORK', status: 'COMPLETED', ...overrides })

test('uses original local starts on both sides of the year, regardless of finish or resume time', () => {
  const data = [
    session('2025-12-31T21:59:00Z'), session('2025-12-31T22:00:00Z'),
    session('2027-01-01T00:15:00Z', 60, { originalStartedAt: '2026-12-31T21:59:00Z' }),
    session('2026-12-31T22:00:00Z'),
  ]
  const report = buildYearReport(data, 'Europe/Kyiv', end)!
  assert.equal(report.minutes, 85)
  assert.deepEqual(report.first, { date: '2026-01-01', time: '00:00', minutes: 25 })
  assert.deepEqual(report.stars, [25, 60])
  assert.equal(buildYearReport(data, 'America/New_York', end)?.minutes, 85)
})

test('matches statistics for stopped timers and skips breaks, zero, future and ongoing sessions', () => {
  const at = '2026-10-10T12:30:00Z'
  const data = [
    session(at, 25, { status: 'CANCELLED', remainingSeconds: 600 }),
    session(at, 40, { type: 'TIME_TRACKING', status: 'CANCELLED', remainingSeconds: 84000 }),
    session(at, 25, { remainingSeconds: 1500 }), session(at, 15, { type: 'SHORT_BREAK' }),
    session(at, 25, { status: 'ACTIVE' }), session('2026-11-11T00:00:00Z'),
  ]
  const report = buildYearReport(data, 'UTC', new Date(at))!
  assert.equal(report.minutes, 55)
  assert.equal(report.sessions, 2)
  assert.deepEqual(report.lengths, [1, 1, 0])
  assert.equal(buildYearReport(data.slice(2), 'UTC', new Date(at)), null)
})

test('reconstructs chronological repeat sessions and the highest milestone without exposing private fields', () => {
  const early = { ...session('2026-04-01T08:00:00Z', 20), projectName: 'private', task: 'private' }
  const report = buildYearReport([
    session('2026-04-02T12:00:00Z', 140), session('2026-04-01T10:00:00Z', 30),
    session('2026-04-01T14:00:00Z', 40), session('2026-04-02T11:00:00Z', 80), early,
  ], 'UTC', end)!
  assert.equal(report.repeatDays, 2)
  assert.equal(report.extraMinutes, 210)
  assert.deepEqual(report.stars, [90, 220])
  assert.equal(report.minutes, 310)
  assert.equal(starType(report), 'binary')
  assert.deepEqual(report.milestone, { date: '2026-04-02', minutes: 300, session: 5 })
  assert(!JSON.stringify(report).includes('private'))
})

test('counts calendar days away across DST and selects the first return after the longest pause', () => {
  const report = buildYearReport(['03-28', '04-05', '04-13'].map(d => session('2026-' + d + 'T06:00:00Z')), 'Europe/Kyiv', end)!
  assert.deepEqual(report.comeback, { from: '2026-03-28', to: '2026-04-05', skipped: 7, minutes: 25 })
})

test('weekday quiz counts separate dates and omits tied or undersampled results', () => {
  const report = (days: number[]) => buildYearReport(days.map(d => session('2026-01-' + d + 'T06:00:00Z')), 'UTC', end)!
  assert.equal(quizDays(report([12, 13, 14, 14, 14])), null)
  assert.equal(quizDays(report([12, 13, 19])), null)
  assert.deepEqual(quizDays(report([12, 13, 14, 19])), { answer: 0, choices: [0, 1, 2] })
})

test('a single session and a second visit on the last day get only relevant chapters', () => {
  const data = [session('2026-12-30T11:00:00Z'), session('2026-12-31T21:59:00Z', 5)]
  const before = buildYearReport(data, 'Europe/Kyiv', new Date('2026-12-31T14:00:00Z'))!
  assert.deepEqual(chaptersFor(before), ['cover', 'first', 'map', 'final'])
  assert.equal(before.minutes, 25)
  const after = buildYearReport(data, 'Europe/Kyiv', end)!
  assert.deepEqual(after.stars, [25, 5])
  assert.equal(starType(after), 'spark')
  assert.equal(after.minutes, 30)
})

test('session duration bands map to an explanation even for mixed habits', () => {
  const type = (...durations: number[]) => starType(buildYearReport(durations.map(n => session('2026-03-20T11:00:00Z', n)), 'UTC', end)!)
  assert.equal(type(19, 10, 50), 'meteor')
  assert.equal(type(19, 20, 44), 'beacon')
  assert.equal(type(10, 45, 60), 'pulsar')
  assert.equal(type(19, 20, 45), 'prism')
})

test('the same active days always give the same map and only the brightest seven are connected', () => {
  const weights = Array.from({ length: 365 }, (_, i) => i + 1)
  const chart = constellation(weights)
  assert.deepEqual(chart, constellation(weights))
  assert.equal(chart.points.length, 365)
  assert.deepEqual(chart.path, chart.points.slice(-7))
  assert(chart.points.every(p => p.x > 0 && p.x < 320 && p.y > 0 && p.y < 190))
  assert.equal(constellation([15]).points[0].x, 160)
})
