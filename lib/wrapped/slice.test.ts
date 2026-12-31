import assert from 'node:assert/strict'
import test from 'node:test'
import { ALONE, OTHERS, buildYearSlice, monthOf, scenesFor, summarizeSlice, type Seed, type TimedSession } from './slice'

const now = new Date('2027-01-05T00:00:00Z')
let next = 0
const session = (at: string, minutes = 25, extra: Partial<TimedSession> = {}): TimedSession =>
  ({ id: String(next++), startedAt: new Date(at), duration: minutes, remainingSeconds: 0, type: 'WORK', status: 'COMPLETED', ...extra })
const seed = (extra: Partial<Seed> = {}): Seed => ({ day: 0, start: 600, minutes: 25, plan: 25, stopped: false, who: ALONE, ...extra })
const summary = (seeds: Seed[], company = true) => summarizeSlice({ seeds, friends: [], company })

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
