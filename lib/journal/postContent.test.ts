import assert from 'node:assert/strict'
import test from 'node:test'
import { extractTags, joinQuote, localPeriodStart, periodEnd, postPeriod, splitQuote, validTag } from './postContent'

const id = '3f2b8c1a-1111-4222-8333-444455556666'

test('quote markers round-trip and never stack', () => {
  assert.deepEqual(splitQuote(joinQuote('Nice work', id)), { content: 'Nice work', quoteId: id })
  assert.deepEqual(splitQuote(joinQuote('', id)), { content: '', quoteId: id })
  assert.equal(joinQuote(joinQuote('Hi', id), id), joinQuote('Hi', id))
  assert.deepEqual(splitQuote('See [post:x] here'), { content: 'See [post:x] here', quoteId: null })
})

test('hashtags support unicode, dedupe case and ignore headings and numbers', () => {
  assert.deepEqual(extractTags('#Focus day\n## Heading\n#фокус #focus #1 a#nope'), ['focus', 'фокус'])
  assert.equal(validTag('100'), false)
  assert.equal(validTag('a b'), false)
})

test('periods derive from stored dates, including legacy Monday updates', () => {
  const from = new Date('2026-12-21T00:00:00Z')
  assert.equal(postPeriod({ statsFrom: null, statsTo: from }), 'total')
  assert.equal(postPeriod({ statsFrom: from, statsTo: periodEnd('day', from) }), 'day')
  assert.equal(postPeriod({ statsFrom: from, statsTo: periodEnd('week', from) }), 'week')
  assert.equal(postPeriod({ statsFrom: from, statsTo: new Date('2026-12-21T09:00:00Z') }), 'week')
})

test('local weeks start on Monday', () => {
  assert.equal(localPeriodStart('week', new Date(2026, 11, 27, 15)).getDate(), 21)
  assert.equal(localPeriodStart('day', new Date(2026, 11, 23, 15)).getHours(), 0)
})
