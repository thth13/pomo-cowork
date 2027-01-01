import assert from 'node:assert/strict'
import test from 'node:test'
import {
  checkInRound, closesAt, focusedMs, groupProgress, joinRound, nextChange, officialId, officialStart, officialStarts,
  phaseAt, sessionEnd, standing, validPlan, type Progress,
} from './schedule'

const minute = 60_000
const plan = { startsAt: Date.UTC(2026, 11, 27, 15), minutes: 25, rounds: 2, rest: 5 }
const at = (minutes: number) => plan.startsAt + minutes * minute
const member = (values: Partial<Progress> = {}): Progress => ({ first: 1, round: 0, entered: null, left: null, ...values })

test('everyone derives the same phase from the schedule', () => {
  assert.equal(phaseAt(plan, at(-1)).phase, 'waiting')
  assert.deepEqual(phaseAt(plan, at(0)), { phase: 'focus', round: 1, start: at(0), end: at(25) })
  assert.deepEqual(phaseAt(plan, at(25)), { phase: 'break', round: 1, start: at(25), end: at(30) })
  assert.deepEqual(phaseAt(plan, at(30)), { phase: 'focus', round: 2, start: at(30), end: at(55) })
  assert.equal(phaseAt(plan, at(55)).phase, 'complete')
  assert.equal(sessionEnd(plan), at(55))
})

test('a newcomer gets the first round that is still open', () => {
  assert.equal(joinRound(plan, at(-600)), 1)
  assert.equal(joinRound(plan, at(9)), 1)
  assert.equal(joinRound(plan, at(10)), 2)
  assert.equal(joinRound(plan, at(35)), null)
})

test('one check-in is enough, from five minutes before the start', () => {
  assert.equal(checkInRound(plan, member(), at(-6)), null)
  assert.equal(checkInRound(plan, member(), at(-5)), 1)
  assert.equal(checkInRound(plan, member(), at(10)), null)
  assert.equal(checkInRound(plan, member({ round: 2 }), at(25)), null)
  assert.equal(checkInRound(plan, member({ first: 2 }), at(24)), null)
  assert.equal(checkInRound(plan, member({ first: 2 }), at(25)), 2)
})

test('whoever checked in stays until the end or until they leave', () => {
  assert.equal(standing(plan, member(), at(9)), 'waiting')
  assert.equal(standing(plan, member(), at(10)), 'missed')
  assert.equal(standing(plan, member({ round: 2 }), at(-2)), 'in')
  assert.equal(standing(plan, member({ round: 2 }), at(27)), 'in')
  assert.equal(standing(plan, member({ round: 2 }), at(40)), 'in')
  assert.equal(standing(plan, member({ round: 2 }), at(55)), 'finished')
  assert.equal(standing(plan, member({ round: 1, left: at(12) }), at(20)), 'left')
  assert.equal(standing(plan, member({ first: 2 }), at(20)), 'waiting')
})

test('focus counts from arrival, stops when leaving and excludes breaks', () => {
  assert.equal(focusedMs(plan, member({ round: 1, entered: at(-3) }), at(10)), 10 * minute)
  assert.equal(focusedMs(plan, member({ round: 1, entered: at(8) }), at(27)), 17 * minute)
  assert.equal(focusedMs(plan, member({ round: 2, entered: at(8) }), at(90)), 42 * minute)
  assert.equal(focusedMs(plan, member({ round: 2, entered: at(0), left: at(12) }), at(90)), 12 * minute)
  assert.equal(focusedMs(plan, member({ first: 2, round: 2, entered: at(31) }), at(90)), 24 * minute)
  assert.equal(focusedMs(plan, member({ round: 1, entered: at(-3) }), at(-1)), 0)
})

test('the automatic goal keeps people who left but not people who never came', () => {
  const group = [member({ round: 2, entered: at(0) }), member({ round: 2, entered: at(0), left: at(25) }), member()]
  assert.deepEqual(groupProgress(plan, group, null, at(55)), { done: 75 * minute, goal: 100 * minute, active: 1 })
  assert.equal(groupProgress(plan, group, 600, at(55)).goal, 600 * minute)
})

test('pages know when to look again', () => {
  assert.equal(nextChange(plan, at(0)), closesAt(plan, 1))
  assert.equal(nextChange(plan, at(12)), at(25))
  assert.equal(nextChange(plan, at(55)), null)
})

test('official sessions have predictable addresses', () => {
  const now = at(20)
  assert.equal(officialId(plan.startsAt), 'pomo-2026122715')
  assert.equal(officialStart('pomo-2026122715', now), plan.startsAt)
  assert.equal(officialStart('pomo-2026122716', now), null)
  assert.equal(officialStart('pomo-2026023003', now), null)
  assert.equal(officialStart('pomo-2030010100', now), null)
  assert.deepEqual(officialStarts(now, 2), [plan.startsAt, plan.startsAt + 180 * minute])
})

test('plans stay within reason', () => {
  assert.ok(validPlan({ minutes: 50, rounds: 2, rest: 10 }))
  assert.ok(!validPlan({ minutes: 90, rounds: 6, rest: 5 }))
  assert.ok(!validPlan({ minutes: 9, rounds: 1, rest: 5 }))
  assert.ok(!validPlan({ minutes: 25.5, rounds: 1, rest: 5 }))
})
