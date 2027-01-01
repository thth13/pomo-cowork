import { NextRequest, NextResponse } from 'next/server'
import { resolveExistingOrAnonymousUserId } from '@/lib/anonymousServer'
import { getTokenFromHeader } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { GroupProblem } from './server'

const status = { missing: 404, signin: 401, invalid: 400, language: 400, closed: 409, busy: 409, full: 409, limit: 409 }

/** Guests take part too: an ad should lead to focusing, not to a registration form. */
export function groupUser(request: NextRequest, createAnonymous = false) {
  return resolveExistingOrAnonymousUserId(
    prisma, getTokenFromHeader(request.headers.get('authorization')), request.headers.get('x-anonymous-id'), { createAnonymous },
  )
}

export async function respond(load: () => Promise<object | null>) {
  const headers = { 'Cache-Control': 'private, no-store' }
  try {
    return NextResponse.json({ ...await load(), serverNow: Date.now() }, { headers })
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: 'invalid' }, { status: 400, headers })
    if (error instanceof GroupProblem) return NextResponse.json({ error: error.code }, { status: status[error.code], headers })
    console.error('Group session error:', error)
    return NextResponse.json({ error: 'server' }, { status: 500, headers })
  }
}
