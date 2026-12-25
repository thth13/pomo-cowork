import assert from 'node:assert/strict'
import test from 'node:test'
import { isClientSessionId, overlapsRecorded, parseOfflineSession } from './offlineSessions'

const now = Date.parse('2026-12-25T12:00:00.000Z')
const at = (time: string) => `2026-12-25T${time}.000Z`
const session = (changes: Record<string, unknown> = {}) => ({
  id: '0b0f7a52-7c1e-4d4e-9a55-1c2f3a4b5c6d', type: 'WORK', task: 'Focus', duration: 25, status: 'COMPLETED',
  startedAt: at('11:00:00'), originalStartedAt: at('11:00:00'), endedAt: at('11:40:00'), remainingSeconds: 0, ...changes,
})

test('a completed countdown ends when its time is up', () => {
  assert.equal(parseOfflineSession(session(), now)?.endedAt?.toISOString(), at('11:25:00'))
})

test('time that has not passed is refused', () => {
  assert.equal(parseOfflineSession(session({ startedAt: at('11:50:00'), originalStartedAt: at('11:50:00') }), now), null)
  assert.equal(parseOfflineSession(session({ startedAt: at('13:00:00') }), now), null)
  assert.equal(parseOfflineSession(session({ status: 'CANCELLED', endedAt: at('11:05:00'), remainingSeconds: 300 }), now), null)
  assert.equal(parseOfflineSession(session({ originalStartedAt: '2026-10-01T00:00:00.000Z' }), now), null)
})

test('a stopped session keeps the time worked, pauses included', () => {
  const parsed = parseOfflineSession(session({ status: 'CANCELLED', startedAt: at('11:10:00'), endedAt: at('11:20:00'), remainingSeconds: 900 }), now)
  assert.equal(parsed?.remainingSeconds, 900)
  assert.equal(parsed?.endedAt?.toISOString(), at('11:20:00'))
})

test('malformed input is refused', () => {
  for (const broken of [null, 'x', session({ type: 'NAP' }), session({ duration: 0 }), session({ duration: 1000 }), session({ status: 'PAIRED' }),
    session({ remainingSeconds: 1.5 }), session({ startedAt: 'soon' }), session({ task: ' ' })]) assert.equal(parseOfflineSession(broken, now), null)
  assert.equal(isClientSessionId('cm123'), false)
  assert.equal(isClientSessionId(session().id), true)
})

test('minutes already recorded elsewhere do not count twice', () => {
  const parsed = parseOfflineSession(session(), now)!
  const other = (start: string, end: string) => [{ startedAt: new Date(at(start)), endedAt: new Date(at(end)), duration: 25 }]
  assert.equal(overlapsRecorded(parsed, other('11:10:00', '11:35:00')), true)
  assert.equal(overlapsRecorded(parsed, other('11:25:00', '11:50:00')), false)
  assert.equal(overlapsRecorded(parsed, other('10:30:00', '11:50:00')), false)
})
