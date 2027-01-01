import { NextRequest, NextResponse } from 'next/server'
import { nextGroupId } from '@/lib/groups/server'

export const dynamic = 'force-dynamic'

/** An address for ads and links that always leads to the next session. */
export async function GET(request: NextRequest) {
  const id = await nextGroupId().catch(() => null)
  const url = request.nextUrl.clone()
  url.pathname = id ? `/sessions/${id}` : '/sessions'
  return NextResponse.redirect(url, { headers: { 'Cache-Control': 'no-store' } })
}
