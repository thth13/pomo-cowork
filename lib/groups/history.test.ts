import assert from 'node:assert/strict'
import test from 'node:test'
import { compareDays, sharedMs, summarizeGroups, type HistoryPerson } from './history'
import type { Progress } from './schedule'

const minute = 60_000
const plan = { startsAt: Date.UTC(2026, 11, 27, 15), minutes: 25, rounds: 2, rest: 5 }
const later = plan.startsAt + 24 * 60 * minute
const member = (values: Partial<Progress> = {}): Progress => ({ first: 1, round: 2, entered: plan.startsAt, left: null, ...values })
const person = (id: string, guest = false): HistoryPerson => ({ id, username: id, displayName: null, avatarUrl: null, guest })

test('only time focused at the same moment is shared', () => {
  assert.equal(sharedMs(plan, member(), member(), later), 50 * minute)
  assert.equal(sharedMs(plan, member(), member({ first: 2 }), later), 25 * minute)
  assert.equal(sharedMs(plan, member({ left: plan.startsAt + 10 * minute }), member({ first: 2 }), later), 0)
})

test('guests are counted but never named', () => {
  const session = (id: string) => ({ id, title: null, plan, mine: member(), others: [
    { ...member(), person: person('mika') }, { ...member(), person: person('guest', true) },
  ] })
  const history = summarizeGroups([session('a'), session('b')], later)
  assert.equal(history.ms, 100 * minute)
  assert.equal(history.people, 2)
  assert.deepEqual(history.companions.map(({ id, sessions }) => [id, sessions]), [['mika', 2]])
  assert.deepEqual(history.recent[1].names, ['mika'])
  assert.equal(history.recent[1].others, 2)
  assert.deepEqual(history.recent[1].regular, { name: 'mika', sessions: 2 })
})

test('days are compared only when there are enough of both', () => {
  const daily = new Map(Array.from({ length: 10 }, (_, index) => [`2026-12-${10 + index}`, index % 2 ? 60 : 90]))
  const group = new Set(Array.from(daily.keys()).filter((_, index) => index % 2 === 0))
  assert.deepEqual(compareDays(daily, group), { group: 90, other: 60 })
  daily.delete('2026-12-19')
  assert.equal(compareDays(daily, group), null)
})
