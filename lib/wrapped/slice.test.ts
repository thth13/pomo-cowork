import assert from 'node:assert/strict'
import test from 'node:test'
import { ALONE, OTHERS, buildYearSlice, monthOf, scenesFor, summarizeSlice, type Seed, type TimedSession } from './slice'

const now = new Date('2027-01-05T00:00:00Z')
let next = 0
const session = (at: string, minutes = 25, extra: Partial<TimedSession> = {}): TimedSession =>
  ({ id: String(next++), startedAt: new Date(at), duration: minutes, remainingSeconds: 0, type: 'WORK', status: 'COMPLETED', ...extra })
const seed = (extra: Partial<Seed> = {}): Seed => ({ day: 0, start: 600, minutes: 25, plan: 25, stopped: false, who: ALONE, project: -1, ...extra })
const summary = (seeds: Seed[], company = true) => summarizeSlice({ seeds, friends: [], projects: ['Atlas'], company })

test('uses local 2026 dates and leaves private fields on the server', () => {
  const private_ = { ...session('2025-12-31T22:30:00Z'), task: 'secret', projectName: 'secret' }
  const slice = buildYearSlice([private_, session('2026-12-31T22:30:00Z')], 'Europe/Kyiv', [], new Set(), now)!
  assert.deepEqual(slice.seeds, [seed({ start: 30 })])
  assert.ok(!JSON.stringify(slice).includes('secret'))
  assert.equal(buildYearSlice([], 'UTC', [], null, now), null)
})

test('separates stopped timers, finished timers and the stopwatch', () => {
  const { seeds } = buildYearSlice([
    session('2026-03-01T10:00:00Z', 25, { status: 'CANCELLED', remainingSeconds: 480 }),
    session('2026-03-01T11:00:00Z'),
    session('2026-03-01T12:00:00Z', 40, { type: 'TIME_TRACKING', status: 'CANCELLED' }),
  ], 'UTC', [], new Set(), now)!
  assert.deepEqual(seeds.map(s => [s.minutes, s.plan, s.stopped]), [[17, 25, true], [25, 25, false], [40, null, false]])
  const result = summary(seeds)
  assert.equal(result.finished, 1)
  assert.equal(result.stopped, 1)
  assert.ok(!scenesFor(summary([seed({ plan: null })])).includes('minute'))
})

test('counts a friend only for half the session or more, and only since the friendship', () => {
  const mine = [session('2026-05-01T10:00:00Z', 60), session('2026-05-02T10:00:00Z', 60), session('2026-05-03T10:00:00Z', 60), session('2026-05-04T10:00:00Z', 60)]
  const slice = buildYearSlice(mine, 'UTC', [
    { name: 'Mika', since: new Date('2026-05-02T00:00:00Z'), sessions: [
      session('2026-05-01T10:00:00Z', 60), session('2026-05-02T10:30:00Z', 60), session('2026-05-03T10:31:00Z', 60)] },
    { name: 'Leo', since: new Date('2026-01-01T00:00:00Z'), sessions: [] },
  ], new Set([mine[3].id]), now)!
  assert.deepEqual(slice.friends, ['Mika'])
  assert.deepEqual(slice.seeds.map(s => s.who), [ALONE, 0, ALONE, OTHERS])
  assert.equal(summarizeSlice(slice).company, 50)
  assert.ok(!scenesFor(summary([seed()], false)).includes('company'))
})

test('keeps friends beyond the fourth as company', () => {
  const mine = Array.from({ length: 5 }, (_, i) => session(`2026-05-0${i + 1}T10:00:00Z`, 60 - i))
  const friends = mine.map((m, i) => ({ name: 'F' + i, since: new Date(0), sessions: [m] }))
  assert.deepEqual(buildYearSlice(mine, 'UTC', friends, new Set(), now)!.seeds.map(s => s.who), [0, 1, 2, 3, OTHERS])
})

test('names a tricky minute only when stops cluster', () => {
  const stop = (minutes: number) => seed({ minutes, stopped: true })
  const clustered = summary([...Array.from({ length: 6 }, () => stop(17)), stop(3), seed(), seed(), seed()])
  assert.deepEqual(clustered.weak, { minute: 17, count: 6, beyond: 18, finished: 100 })
  assert.equal(summary([stop(17), stop(17), seed()]).weak, null)
  assert.equal(summary(Array.from({ length: 40 }, (_, i) => stop(i % 20 + 2))).weak, null)
})

test('finds the longest streak across months and treats 1 am as late', () => {
  const result = summary([seed({ day: 2 }), seed({ day: 30, start: 60 }), seed({ day: 31, start: 420 }), seed({ day: 32 })])
  assert.deepEqual(result.streak, [30, 32])
  assert.equal(result.earliest, 420)
  assert.equal(result.latest, 60)
  assert.equal(monthOf(30), 0)
  assert.equal(monthOf(31), 1)
  assert.equal(monthOf(364), 11)
  assert.equal(result.variety, 'tim')
})

test('ranks projects by time under one name and groups the rest', () => {
  const on = (i: number, minutes: number, day = '01') => session(`2026-06-${day}T${10 + i}:00:00Z`, minutes, { project: { key: 'work:' + i, name: 'P' + i } })
  const slice = buildYearSlice([...[1, 2, 3, 4, 5, 6].map(i => on(i, i * 5)), on(1, 60, '09'), session('2026-06-02T10:00:00Z', 90)], 'UTC', [], new Set(), now)!
  assert.deepEqual(slice.projects, ['P1', 'P6', 'P5', 'P4', 'P3'])
  assert.ok(!JSON.stringify(slice).includes('work:'))
  const result = summarizeSlice(slice)
  assert.deepEqual(result.projects.map(p => [p.id, p.name, p.minutes]), [[0, 'P1', 65], [1, 'P6', 30], [2, 'P5', 25], [3, 'P4', 20], [4, 'P3', 15], [5, undefined, 10]])
  assert.equal(result.projectMinutes, 165)
  assert.deepEqual(result.projectSpan, [151, 159])
  assert.ok(!scenesFor(summary([seed()])).includes('project'))
})

test('adds up the year by week and month and finds the longest session', () => {
  const result = summary([seed(), seed({ day: 6, minutes: 50 }), seed({ day: 7 }), seed({ day: 364, minutes: 190 }), seed({ day: 363, minutes: 10 })])
  assert.deepEqual([result.weeks.length, result.weeks[0], result.weeks[1], result.weeks[51]], [52, 75, 25, 200])
  assert.equal(result.weeks.reduce((a, b) => a + b, 0), result.total)
  assert.deepEqual([result.topMonth, result.topMonthSessions, result.topWeek], [11, 2, 51])
  assert.deepEqual([result.longest.day, result.longest.minutes, result.longestTimes, result.typical], [364, 190, 1, 25])
})
