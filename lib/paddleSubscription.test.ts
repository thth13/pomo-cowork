import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { getPaymentState } from './paddleSubscription'

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })

function paddle(responses: Record<string, unknown>, status = 200) {
  const paths: string[] = []
  globalThis.fetch = (async (url: string) => {
    const path = new URL(url).pathname
    paths.push(path)
    return Response.json(responses[path] ?? { error: { code: 'failed' } }, { status: responses[path] ? 200 : status })
  }) as typeof fetch
  return paths
}

test('does not ask Paddle about an account without a subscription', async () => {
  const paths = paddle({})
  assert.equal((await getPaymentState(null)).status, 'none')
  assert.deepEqual(paths, [])
})

test('returns the payment update link of an unpaid subscription', async () => {
  paddle({ '/subscriptions/sub_1': { data: {
    id: 'sub_1', status: 'past_due', management_urls: { update_payment_method: 'https://portal.example/update' },
  } } })
  assert.deepEqual(await getPaymentState('sub_1'), { status: 'past_due', updateUrl: 'https://portal.example/update' })
})

test('follows an older transaction ID to its subscription', async () => {
  paddle({
    '/transactions/txn_1': { data: { subscription_id: 'sub_1' } },
    '/subscriptions/sub_1': { data: { id: 'sub_1', status: 'past_due' } },
  })
  assert.equal((await getPaymentState('txn_1')).status, 'past_due')
})

test('treats only subscriptions that will renew as active', async () => {
  const state = (data: object) => {
    paddle({ '/subscriptions/sub_1': { data: { id: 'sub_1', ...data } } })
    return getPaymentState('sub_1').then(({ status }) => status)
  }
  assert.equal(await state({ status: 'active' }), 'active')
  assert.equal(await state({ status: 'active', scheduled_change: { action: 'cancel' } }), 'none')
  assert.equal(await state({ status: 'canceled' }), 'none')
})

test('reports a Paddle outage instead of no debt, but ignores a missing subscription', async () => {
  paddle({}, 500)
  await assert.rejects(getPaymentState('sub_1'))
  paddle({}, 404)
  assert.equal((await getPaymentState('sub_1')).status, 'none')
})
