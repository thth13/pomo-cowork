import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import type { PublicPair } from '@/lib/friends/types'

export const dynamic = 'force-dynamic'

const visible = { isAnonymous: false, NOT: { settings: { offline: true } } }
// Everyone gets the same list, so the CDN answers most polls instead of this function.
const headers = {
  'Cache-Control': 'public, max-age=0, must-revalidate',
  'Vercel-CDN-Cache-Control': 'max-age=10',
}
const member = { select: { id: true, username: true, displayName: true, avatarUrl: true } } as const

// Public presence excludes room identifiers, tasks and video signalling data.
export async function GET() {
  const rows = await prisma.focusSession.findMany({
    where: {
      status: 'active', phaseEnd: { gt: new Date() }, senderDone: false, recipientDone: false,
      sender: visible, recipient: visible,
    },
    select: { sender: member, recipient: member, phase: true, phaseStart: true, phaseEnd: true },
  })
  const pairs: PublicPair[] = rows.map(row => ({
    members: [row.sender, row.recipient], resting: row.phase === 'break', start: +row.phaseStart, end: +row.phaseEnd,
  }))
  return NextResponse.json({ pairs, serverNow: Date.now() }, { headers })
}
