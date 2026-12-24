import type { NextRequest } from 'next/server'

export const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID

/** Marks a sign-in started in the iOS app, which shares the website's redirect address. */
export const APP_STATE_PREFIX = 'app.'

export const googleRedirectUri = (request: NextRequest) => `${new URL(request.url).origin}/api/auth/google/callback`

export function appCallback(state: string, code: string | null, error: string | null) {
  const query = new URLSearchParams({ state: state.slice(APP_STATE_PREFIX.length) })
  if (code) query.set('code', code)
  else query.set('error', error || 'missing_code')
  return `pomo://google?${query}`
}

export interface GoogleProfile {
  email: string
  name?: string
  picture?: string
}

/** Trades a code from the iOS app for the Google profile. Google checks the PKCE verifier. Returns null if refused. */
export async function exchangeGoogleCode(request: NextRequest, code: unknown, codeVerifier: unknown): Promise<GoogleProfile | null> {
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET
  if (!GOOGLE_CLIENT_ID || !clientSecret) throw new Error('Google OAuth is not configured')
  if (typeof code !== 'string' || !code || typeof codeVerifier !== 'string' || !codeVerifier) return null

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      code, code_verifier: codeVerifier, client_id: GOOGLE_CLIENT_ID, client_secret: clientSecret,
      redirect_uri: googleRedirectUri(request), grant_type: 'authorization_code',
    }),
    cache: 'no-store',
  })
  if (!response.ok) {
    console.error('Google code exchange failed:', response.status)
    return null
  }
  const { id_token: idToken } = await response.json()
  if (typeof idToken !== 'string') return null

  const info = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, { cache: 'no-store' })
  if (!info.ok) return null
  const profile = await info.json()
  if (profile.aud !== GOOGLE_CLIENT_ID || !profile.email || String(profile.email_verified) !== 'true') return null
  return { email: profile.email, name: profile.name, picture: profile.picture }
}
