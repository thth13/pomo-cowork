import { Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { isValidAnonymousId } from '@/lib/anonymousProfile'
import { prisma } from '@/lib/db'
import { VISITOR_COOKIE } from '@/lib/guestVisits'
import { ACTIVITY_EXCLUDED_USERNAME, isWorkspaceTool, shouldRecordPageVisit, type ToolReport } from '@/lib/workspaceActivity'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'no-store' }
const result = (status: number) => new NextResponse(null, { status, headers })
const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value)
const pathname = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 500 && value.startsWith('/') && !value.startsWith('//') && !/[?#\\\u0000-\u001f]/.test(value)

function toolReport(value: Partial<ToolReport> | null): value is ToolReport {
  return !!value && uuid(value.id) && isWorkspaceTool(value.tool) && pathname(value.pagePath)
    && typeof value.elapsedMs === 'number' && Number.isSafeInteger(value.elapsedMs) && value.elapsedMs >= 0
}

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get('origin')
    if (request.headers.get('sec-fetch-site') === 'cross-site' || (origin && origin !== request.nextUrl.origin)) return result(403)
    if (!request.headers.get('content-type')?.startsWith('application/json')) return result(415)
    const raw = await request.text()
    if (raw.length > 24_000) return result(413)
    let body
    try { body = JSON.parse(raw) } catch { return result(400) }
    if (body?.kind === 'page') {
      if (!uuid(body.id) || !pathname(body.pagePath)) return result(400)
      if (!shouldRecordPageVisit(body.pagePath)) return result(204)
    } else if (body?.kind === 'focus-friends-click') {
      if (!uuid(body.id)) return result(400)
    } else if (body?.kind === 'tools') {
      if (!['open', 'close'].includes(body.action) || !Array.isArray(body.tools) || !body.tools.length || body.tools.length > 32
        || !body.tools.every(toolReport) || new Set(body.tools.map((item: ToolReport) => item.id.toLowerCase())).size !== body.tools.length) return result(400)
    } else return result(400)

    let userId: string | null = null
    let visitorId: string | null = null
    const auth = request.headers.get('authorization')
    if (auth !== null) {
      const token = getTokenFromHeader(auth)
      const payload = token && verifyToken(token)
      if (!payload || typeof payload.userId !== 'string' || !payload.userId) return result(401)
      userId = payload.userId
    } else {
      const guest = body.visitorId ?? request.cookies.get(VISITOR_COOKIE)?.value
      if (!isValidAnonymousId(guest) || guest.length > 80) return result(204)
      visitorId = guest
    }

    // Use the current account name even when a valid token predates a rename.
    const allowedActor = userId ? Prisma.sql`WHERE NOT EXISTS (
      SELECT 1 FROM users WHERE id = ${userId} AND lower(username) = ${ACTIVITY_EXCLUDED_USERNAME}
    )` : Prisma.sql`WHERE EXISTS (
      SELECT 1 FROM users WHERE id = ${visitorId} AND "isAnonymous" AND lower(username) <> ${ACTIVITY_EXCLUDED_USERNAME}
    )`
    if (body.kind === 'focus-friends-click') {
      await prisma.$executeRaw`
        INSERT INTO focus_friends_activity (id, "userId")
        SELECT ${body.id}::uuid::text, id FROM users
        WHERE id = ${userId ?? visitorId} AND (${userId !== null} OR "isAnonymous")
          AND lower(username) <> ${ACTIVITY_EXCLUDED_USERNAME}
        ON CONFLICT (id) DO NOTHING
      `
    } else if (body.kind === 'page') {
      await prisma.$executeRaw`
        INSERT INTO page_visits (id, "pagePath", "userId", "visitorId")
        SELECT ${body.id}::uuid, ${body.pagePath}, ${userId}, ${visitorId} ${allowedActor}
        ON CONFLICT (id) DO NOTHING
      `
    } else {
      const now = new Date()
      const closedAt = body.action === 'close' ? now : null
      const rows = (body.tools as ToolReport[]).map(item => {
        // Recover the opening if the close reaches the server first.
        const openedAt = new Date(Math.max(0, now.getTime() - item.elapsedMs))
        return Prisma.sql`(${item.id}::uuid, ${item.tool}, ${item.pagePath}, ${userId}, ${visitorId}, ${openedAt}::timestamp, ${closedAt}::timestamp, ${now}::timestamp)`
      })
      await prisma.$executeRaw`
        INSERT INTO workspace_tool_visits AS existing (id, tool, "pagePath", "userId", "visitorId", "openedAt", "closedAt", "lastSeenAt")
        SELECT batch.* FROM (VALUES ${Prisma.join(rows)}) AS batch ${allowedActor}
        ON CONFLICT (id) DO UPDATE SET
          "lastSeenAt" = GREATEST(existing."lastSeenAt", EXCLUDED."lastSeenAt"),
          "closedAt" = GREATEST(existing."openedAt", EXCLUDED."closedAt")
        WHERE existing."closedAt" IS NULL AND existing.tool = EXCLUDED.tool
          AND EXCLUDED."closedAt" IS NOT NULL
          AND existing."userId" IS NOT DISTINCT FROM EXCLUDED."userId"
          AND existing."visitorId" IS NOT DISTINCT FROM EXCLUDED."visitorId"
      `
    }
    return result(204)
  } catch (error) {
    // Activity tables enforce the verified token's user ID in the write itself.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2010' && error.meta?.code === '23503') return result(401)
    console.error('Could not record workspace activity:', error)
    return result(500)
  }
}
