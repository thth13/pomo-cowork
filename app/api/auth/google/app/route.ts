import { NextRequest, NextResponse } from 'next/server'
import { isValidAnonymousId } from '@/lib/anonymousProfile'
import { generateToken } from '@/lib/auth'
import { APP_STATE_PREFIX, exchangeGoogleCode, GOOGLE_CLIENT_ID, googleRedirectUri } from '@/lib/googleCode'
import { resolveGoogleUser } from '@/lib/googleUser'
import { linkRequestGuestVisits } from '@/lib/guestVisits'
import { recordUserCountry } from '@/lib/userCountry'

export const dynamic = 'force-dynamic'

const PKCE_VALUE = /^[A-Za-z0-9_-]{43}$/

// The iOS app opens this address in the system's sign-in window.
export async function GET(request: NextRequest) {
  const challenge = request.nextUrl.searchParams.get('challenge') ?? ''
  const state = request.nextUrl.searchParams.get('state') ?? ''
  if (!PKCE_VALUE.test(challenge) || !PKCE_VALUE.test(state)) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }
  if (!GOOGLE_CLIENT_ID) return NextResponse.json({ error: 'Google OAuth is not configured' }, { status: 500 })

  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: googleRedirectUri(request),
    response_type: 'code',
    scope: 'openid email profile',
    state: APP_STATE_PREFIX + state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    access_type: 'online',
    prompt: 'select_account',
  }).toString()
  return NextResponse.redirect(url)
}

// Finishes the sign-in with the code the window returned.
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const profile = await exchangeGoogleCode(request, body?.code, body?.codeVerifier)
    if (!profile) return NextResponse.json({ error: 'Google sign-in failed. Please try again.' }, { status: 400 })

    const anonymousId = isValidAnonymousId(body.anonymousId) ? body.anonymousId : null
    const { user } = await resolveGoogleUser(profile, anonymousId)
    await recordUserCountry(request, user.id)
    await linkRequestGuestVisits(request, anonymousId, user.id)

    const { password: _, countryCode: _countryCode, ...account } = user
    return NextResponse.json({
      user: account,
      token: generateToken({ userId: user.id, email: user.email, username: user.username }),
    })
  } catch (error) {
    console.error('Google app sign-in error:', error)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}
