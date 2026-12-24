import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { afterEach, beforeEach, test } from 'node:test'
import jwt from 'jsonwebtoken'
import { exchangeAppleCode, revokeAppleToken } from './appleSignIn'

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const realFetch = globalThis.fetch
let sent: { url: string; body: URLSearchParams }[] = []

const reply = (status: number, body?: unknown) => {
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url, body: init.body as URLSearchParams })
    return new Response(body === undefined ? null : JSON.stringify(body), { status })
  }) as typeof fetch
}
const idToken = (claims: object) => jwt.sign({
  iss: 'https://appleid.apple.com', aud: 'work.pomo-co.app', sub: '001.a', email: 'a@example.com', email_verified: 'true', ...claims,
}, 'test')

beforeEach(() => {
  sent = []
  process.env.APPLE_TEAM_ID = 'TEAM123456'
  process.env.APPLE_KEY_ID = 'KEY1234567'
  process.env.APPLE_PRIVATE_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().replace(/\n/g, '\\n')
  delete process.env.APPLE_CLIENT_ID
})
afterEach(() => { globalThis.fetch = realFetch })

test('exchanges a code with a secret Apple can verify', async () => {
  reply(200, { id_token: idToken({ is_private_email: true }), refresh_token: 'r' })
  assert.deepEqual(await exchangeAppleCode('c'), { id: '001.a', email: 'a@example.com', isPrivateEmail: true, refreshToken: 'r' })
  assert.equal(sent[0].url, 'https://appleid.apple.com/auth/token')
  assert.equal(sent[0].body.get('code'), 'c')
  const secret = jwt.verify(sent[0].body.get('client_secret')!, publicKey, { algorithms: ['ES256'], complete: true })
  assert.equal(secret.header.kid, 'KEY1234567')
  const { iss, sub, aud } = secret.payload as jwt.JwtPayload
  assert.deepEqual([iss, sub, aud], ['TEAM123456', 'work.pomo-co.app', 'https://appleid.apple.com'])
})

test('refuses tokens of other apps and issuers, and unverified email', async () => {
  for (const claims of [{ aud: 'other.app' }, { iss: 'https://example.com' }, { sub: '' }]) {
    reply(200, { id_token: idToken(claims) })
    assert.equal(await exchangeAppleCode('c'), null)
  }
  reply(200, { id_token: idToken({ email_verified: 'false' }) })
  assert.equal((await exchangeAppleCode('c'))?.email, null)
})

test('separates a bad code from bad keys', async () => {
  reply(400, { error: 'invalid_grant' })
  assert.equal(await exchangeAppleCode('c'), null)
  assert.equal(await exchangeAppleCode(undefined), null)
  assert.equal(sent.length, 1)
  reply(400, { error: 'invalid_client' })
  await assert.rejects(exchangeAppleCode('c'))
  delete process.env.APPLE_PRIVATE_KEY
  await assert.rejects(exchangeAppleCode('c'), /not configured/)
})

test('revokes a token', async () => {
  reply(200)
  await revokeAppleToken('r')
  assert.equal(sent[0].url, 'https://appleid.apple.com/auth/revoke')
  assert.equal(sent[0].body.get('token'), 'r')
  reply(400, { error: 'invalid_client' })
  await assert.rejects(revokeAppleToken('r'))
})
