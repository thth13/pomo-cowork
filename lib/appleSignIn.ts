import jwt from 'jsonwebtoken'

const APPLE = 'https://appleid.apple.com'

/** Reads the settings on each call, so a missing key fails the request and not the build. */
function client() {
  const { APPLE_TEAM_ID: teamId, APPLE_KEY_ID: keyId, APPLE_PRIVATE_KEY: privateKey } = process.env
  // The iOS app's bundle ID.
  const clientId = process.env.APPLE_CLIENT_ID || 'work.pomo-co.app'
  if (!teamId || !keyId || !privateKey) throw new Error('Sign in with Apple is not configured')
  return {
    client_id: clientId,
    // Hosting settings often hold the key on one line, with \n written out.
    client_secret: jwt.sign({}, privateKey.replace(/\\n/g, '\n'), {
      algorithm: 'ES256', keyid: keyId, issuer: teamId, subject: clientId, audience: APPLE, expiresIn: '5m',
    }),
  }
}

export interface AppleProfile {
  /** Apple's permanent ID of the person. The email can change, this can't. */
  id: string
  email: string | null
  isPrivateEmail: boolean
  refreshToken: string | null
}

/** Trades a code from the iOS app for the Apple profile. Returns null if Apple refuses it. */
export async function exchangeAppleCode(code: unknown): Promise<AppleProfile | null> {
  const credentials = client()
  if (typeof code !== 'string' || !code) return null

  const response = await fetch(`${APPLE}/auth/token`, {
    method: 'POST',
    body: new URLSearchParams({ ...credentials, code, grant_type: 'authorization_code' }),
    cache: 'no-store',
  })
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({ error: undefined }))
    // Wrong keys are our fault, not the person's.
    if (error === 'invalid_client') throw new Error('Apple refused the Sign in with Apple key')
    console.error('Apple code exchange failed:', response.status, error)
    return null
  }

  const { id_token: idToken, refresh_token: refreshToken } = await response.json()
  // The token comes straight from Apple over TLS, so its signature needs no separate check.
  const claims = typeof idToken === 'string' ? jwt.decode(idToken) : null
  if (!claims || typeof claims === 'string' || claims.iss !== APPLE || claims.aud !== credentials.client_id || !claims.sub) return null
  // Apple sends its flags either as booleans or as strings.
  const verified = String(claims.email_verified) === 'true'
  return {
    id: claims.sub,
    email: verified && typeof claims.email === 'string' && claims.email ? claims.email : null,
    isPrivateEmail: String(claims.is_private_email) === 'true',
    refreshToken: typeof refreshToken === 'string' ? refreshToken : null,
  }
}

/** Removes the app from the person's Apple Account. Apple requires this when an account is deleted. */
export async function revokeAppleToken(refreshToken: string) {
  const response = await fetch(`${APPLE}/auth/revoke`, {
    method: 'POST',
    body: new URLSearchParams({ ...client(), token: refreshToken, token_type_hint: 'refresh_token' }),
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(`Apple token revocation failed: ${response.status}`)
}
