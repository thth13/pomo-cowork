import { NextRequest, NextResponse } from 'next/server'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { profileFriends } from '@/lib/friends/state'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const offset = Number(request.nextUrl.searchParams.get('offset'))
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 2147483647) {
    return NextResponse.json({ error: 'Invalid offset' }, { status: 400 })
  }
  const token = getTokenFromHeader(request.headers.get('authorization'))
  const viewerId = token ? verifyToken(token)?.userId : undefined
  if (token && !viewerId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const page = await profileFriends(params.id, viewerId, offset)
    return NextResponse.json(page, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('Could not load profile friends', error)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}
