import assert from 'node:assert/strict'
import test from 'node:test'
import { yearSessions } from './year'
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
  assert.deepEqual(yearSessions(data, 'Europe/Kyiv', end).map(r => [r.date, r.time, r.minutes]), [['2026-01-01', '00:00', 25], ['2026-12-31', '23:59', 60]])
  assert.equal(yearSessions(data, 'America/New_York', end).length, 2)
})

test('matches statistics for stopped timers and skips breaks, zero, future and ongoing sessions', () => {
  const at = '2026-10-10T12:30:00Z'
  const data = [
    session(at, 25, { status: 'CANCELLED', remainingSeconds: 600 }),
    session(at, 40, { type: 'TIME_TRACKING', status: 'CANCELLED', remainingSeconds: 84000 }),
    session(at, 25, { remainingSeconds: 1500 }), session(at, 15, { type: 'SHORT_BREAK' }),
    session(at, 25, { status: 'ACTIVE' }), session('2026-11-11T00:00:00Z'),
  ]
  assert.deepEqual(yearSessions(data, 'UTC', new Date(at)).map(r => r.minutes), [15, 40])
})
