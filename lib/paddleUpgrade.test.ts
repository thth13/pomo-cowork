import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.PADDLE_PRICE_ID_PRO_MONTHLY = 'pri_month'
process.env.PADDLE_PRICE_ID_PRO_YEARLY = 'pri_year'

import { getPlanUpgrade, switchToYearly } from './paddleUpgrade'
import { endReplacedSubscription } from './paddleSubscription'

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })

const member = { id: 'user_1', email: 'demo@example.test', paddleSubscriptionId: 'sub_1' }
const days = (count: number) => new Date(Date.now() + count * 86_400_000).toISOString()
const monthly = {
  id: 'sub_1', status: 'active', collection_mode: 'automatic', next_billed_at: days(10), scheduled_change: null,
  items: [{ price: { id: 'pri_month' }, quantity: 1 }],
}
const totals = (total: string, grand_total: string) => ({ details: { totals: { total, grand_total } } })
const preview = {
  ...monthly, currency_code: 'USD', next_billed_at: days(365), items: [{ price: { id: 'pri_year' }, quantity: 1 }],
  immediate_transaction: totals('4999', '4833'), next_transaction: totals('4999', '4999'),
  recurring_transaction_details: totals('4999', '4999').details,
}

function paddle(reply: (method: string, path: string) => { status?: number; body: unknown }) {
  const calls: { call: string; body: any }[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const path = new URL(url).pathname
    calls.push({ call: `${method} ${path}`, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const { status = 200, body } = reply(method, path)
    return Response.json(body, { status })
  }) as typeof fetch
  return calls
}
const upgrade = (subscription: object, quoted: object = preview) => {
  const calls = paddle((_, path) => ({ body: { data: path.endsWith('/preview') ? quoted : subscription } }))
  return getPlanUpgrade(member).then(result => ({ result, calls }))
}

test('quotes the yearly price minus the unused part of the month', async () => {
  const { result, calls } = await upgrade(monthly)
  assert.equal(result.plan, 'monthly')
  assert.deepEqual(result.quote, {
    currency: 'USD', price: 4999, credit: 166, due: 4833, renewal: 4999, trial: false, nextBilledAt: preview.next_billed_at,
  })
  assert.equal(calls[1].body.proration_billing_mode, 'prorated_immediately')
  assert.equal(calls[1].body.on_payment_failure, 'prevent_change')
})

test('keeps the end of a free trial and charges nothing before it', async () => {
  const trial = { ...monthly, status: 'trialing' }
  const quoted = { ...preview, next_billed_at: trial.next_billed_at, immediate_transaction: null }
  const { result, calls } = await upgrade(trial, quoted)
  assert.equal(result.quote?.trial, true)
  assert.equal(result.quote?.due, 4999)
  assert.equal(calls[1].body.proration_billing_mode, 'do_not_bill')
  await assert.rejects(upgrade(trial, preview))
})

test('does not quote subscriptions that Paddle would refuse to change', async () => {
  for (const subscription of [
    { ...monthly, scheduled_change: { action: 'cancel' } },
    { ...monthly, next_billed_at: days(0.01) },
    { ...monthly, items: [{ price: { id: 'pri_year' }, quantity: 1 }] },
    { ...monthly, status: 'past_due' },
  ]) {
    const { result, calls } = await upgrade(subscription)
    assert.equal(result.quote, null)
    assert.equal(calls.length, 1)
  }
})

test('reports a declined payment with the Paddle error code', async () => {
  paddle(() => ({ status: 400, body: { error: { code: 'subscription_payment_declined' } } }))
  await assert.rejects(switchToYearly('sub_1', false), { code: 'subscription_payment_declined' })
})

test('ending a replaced subscription is safe to repeat but never hides a failure', async () => {
  let status = 'active'
  const calls = paddle(method => {
    if (method === 'POST') { status = 'canceled'; return { status: 400, body: { error: { code: 'already' } } } }
    return { body: { data: { ...monthly, status } } }
  })
  await endReplacedSubscription(member)
  await endReplacedSubscription(member)
  assert.equal(calls.filter(({ call }) => call.startsWith('POST')).length, 1)

  paddle(method => method === 'POST' ? { status: 500, body: {} } : { body: { data: monthly } })
  await assert.rejects(endReplacedSubscription(member))
})

test('finds an unlinked subscription by email only when it names the account', async () => {
  const find = (userId: string) => {
    paddle((_, path) => ({ body: { data: path === '/customers' ? [{ id: 'ctm_1' }]
      : path === '/subscriptions' ? [{ ...monthly, custom_data: { userId } }] : preview } }))
    return getPlanUpgrade({ ...member, paddleSubscriptionId: null }).then(({ plan }) => plan)
  }
  assert.equal(await find('user_1'), 'monthly')
  assert.equal(await find('someone_else'), null)
})
