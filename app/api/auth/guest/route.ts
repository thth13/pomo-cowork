import { randomUUID } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { ensureAnonymousUser } from '@/lib/anonymousServer'
import { generateToken } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { recordUserCountry } from '@/lib/userCountry'

export const dynamic = 'force-dynamic'

// Lets the iOS app be used without registration. The ID is always new: guest IDs are public,
// so a token must never be issued for one the caller names.
export async function POST(request: NextRequest) {
  try {
    const guest = await ensureAnonymousUser(prisma, `anon_${randomUUID()}`)
    if (!guest) throw new Error('Guest was not created')
    await recordUserCountry(request, guest.id)

    const { password: _, countryCode: _countryCode, ...user } = guest
    return NextResponse.json({
      user,
      token: generateToken({ userId: guest.id, email: guest.email, username: guest.username, guest: true }),
    })
  } catch (error) {
    console.error('Guest creation error:', error)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}
