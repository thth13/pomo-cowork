import assert from 'node:assert/strict'
import test from 'node:test'
import { buildStatistics } from './statistics'

const now = new Date('2022-01-10T01:00:00+03:00')
const tracker = {
  id: 'overnight', task: 'Focus', type: 'TIME_TRACKING', status: 'CANCELLED',
  startedAt: '2022-01-09T23:00:00+03:00', endedAt: '2022-01-10T00:05:00+03:00',
  duration: 65, remainingSeconds: 0,
}

test('all tracked minutes belong to the local start day and week', () => {
  const { summary, details } = buildStatistics([tracker], 0, 'Europe/Moscow', now)
  assert.equal(details?.days.find(day => day.date === '2022-01-09')?.minutes, 65)
  assert.equal(summary.today.minutes, 0)
  assert.equal(summary.lastWeek.minutes, 65)
  assert.equal(summary.thisWeek.minutes, 0)
})

test('resuming after midnight keeps the original day and excludes paused time', () => {
  const session = {
    ...tracker, type: 'WORK', status: 'COMPLETED', duration: 5,
    originalStartedAt: tracker.startedAt, startedAt: '2022-01-10T00:00:00+03:00',
    completedAt: tracker.endedAt, remainingSeconds: null,
  }
  const { summary } = buildStatistics([session], 0, 'Europe/Moscow', now)
  assert.equal(summary.lastWeek.minutes, 5)
  assert.equal(summary.today.minutes, 0)
})
