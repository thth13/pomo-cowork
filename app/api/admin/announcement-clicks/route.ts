import { NextRequest, NextResponse } from 'next/server'
import { authorizeAdmin } from '@/lib/adminRequest'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }
const pageSize = 50

export async function GET(request: NextRequest) {
  try {
    const denied = await authorizeAdmin(request)
    if (denied) return denied
    const requestedPage = Number(request.nextUrl.searchParams.get('page') ?? 1)
    if (!Number.isSafeInteger(requestedPage) || requestedPage < 1) {
      return NextResponse.json({ error: 'Invalid page.' }, { status: 400, headers })
    }

    const where = { action: 'open' }
    const total = await prisma.announcementReceipt.count({ where })
    const page = Math.min(requestedPage, Math.max(1, Math.ceil(total / pageSize)))
    const rows = await prisma.announcementReceipt.findMany({
      where,
      orderBy: [{ createdAt: { sort: 'desc', nulls: 'last' } }, { userId: 'asc' }, { announcementId: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        announcementId: true,
        createdAt: true,
        premiumUntil: true,
        user: { select: { id: true, username: true, displayName: true, isAnonymous: true } },
      },
    })
    return NextResponse.json({ rows, total, page, pageSize }, { headers })
  } catch (error) {
    console.error('Admin announcement clicks failed:', error)
    return NextResponse.json({ error: 'Could not load announcement clicks. Please retry.' }, { status: 500, headers })
  }
}
