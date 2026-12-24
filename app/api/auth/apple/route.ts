import { NextRequest, NextResponse } from 'next/server'
import { isValidAnonymousId } from '@/lib/anonymousProfile'
import { exchangeAppleCode } from '@/lib/appleSignIn'
import { resolveAppleUser } from '@/lib/appleUser'
import { generateToken } from '@/lib/auth'
import { linkRequestGuestVisits } from '@/lib/guestVisits'
import { recordUserCountry } from '@/lib/userCountry'

export const dynamic = 'force-dynamic'

// Finishes a sign-in made with the system's Apple sheet in the iOS app.
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const profile = await exchangeAppleCode(body?.code)
    if (!profile) return NextResponse.json({ error: 'Apple sign-in failed. Please try again.' }, { status: 400 })

    const anonymousId = isValidAnonymousId(body.anonymousId) ? body.anonymousId : null
    // Apple gives the name to the app only, and only the first time.
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 60) || undefined : undefined
    const user = await resolveAppleUser(profile, name, anonymousId)
    if (!user) {
      return NextResponse.json({ error: 'Your Apple Account did not share an email address. Please sign up with email.' }, { status: 400 })
    }
    await recordUserCountry(request, user.id)
    await linkRequestGuestVisits(request, anonymousId, user.id)

    const { password: _, countryCode: _countryCode, ...account } = user
    return NextResponse.json({
      user: account,
      token: generateToken({ userId: user.id, email: user.email, username: user.username }),
    })
  } catch (error) {
    console.error('Apple sign-in error:', error)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}
