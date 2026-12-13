import { Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import { authorizeAdmin } from '@/lib/adminRequest'
import { prisma } from '@/lib/db'
import { ACTIVITY_EXCLUDED_USERNAME, isWorkspaceTool, menuPages, workspaceToolNames, type ActivityHistory, type ActivityPerson, type WorkspaceTool } from '@/lib/workspaceActivity'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }
const pageSize = 50
type Transaction = Prisma.TransactionClient

const personColumns = Prisma.sql`v."visitorId", CASE WHEN u.id IS NOT NULL THEN
  jsonb_build_object('id', u.id, 'username', u.username, 'displayName', u."displayName", 'isAnonymous', u."isAnonymous")
  END AS "user"`
const personJoin = Prisma.sql`LEFT JOIN users u ON u.id = COALESCE(v."userId", v."visitorId")
  AND (v."userId" IS NOT NULL OR u."isAnonymous")`
const hasProfile = Prisma.sql`(v."userId" IS NOT NULL OR EXISTS (
  SELECT 1 FROM users u WHERE u.id = v."visitorId" AND u."isAnonymous"
))`

function pagination(total: number, requested: number) {
  return { page: Math.min(requested, Math.max(1, Math.ceil(total / pageSize))), pageSize, total }
}

async function focusFriendsActivity(tx: Transaction, requested: number) {
  const clicks = await tx.focusFriendsActivity.count({ where: { partnerId: null } })
  const starts = await tx.focusFriendsActivity.count({ where: { partnerId: { not: null } } })
  const paging = pagination(clicks + starts, requested)
  const person = { select: { id: true, username: true, displayName: true, isAnonymous: true } }
  const rows = await tx.focusFriendsActivity.findMany({
    select: { id: true, createdAt: true, user: person, partner: person },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: (paging.page - 1) * pageSize,
    take: pageSize,
  })
  return { ...paging, clicks, starts, rows }
}

async function menuPageVisits() {
  const counts = await prisma.$queryRaw<{ path: string; visits: bigint }[]>`
    SELECT path, COUNT(*) AS visits FROM (
      SELECT CASE
        WHEN v."pagePath" ~ '^/user/[^/]+/?$' THEN '/profile'
        WHEN v."pagePath" IN ('/', '/es', '/es/') THEN '/'
        ELSE rtrim(v."pagePath", '/')
      END AS path
      FROM page_visits v WHERE ${hasProfile}
    ) menu_visits
    WHERE path IN (${Prisma.join(menuPages.map(page => page.path))})
    GROUP BY path
  `
  const byPath = new Map(counts.map(row => [row.path, Number(row.visits)] as const))
  const pages = menuPages.map(({ path, name }) => ({ name, count: byPath.get(path) ?? 0 }))
  return { pages: pages.sort((a, b) => b.count - a.count) }
}

const toolVisits = Prisma.sql`FROM workspace_tool_visits v WHERE ${hasProfile} AND NOT EXISTS (
    SELECT 1 FROM users u WHERE u.id = COALESCE(v."userId", v."visitorId") AND lower(u.username) = ${ACTIVITY_EXCLUDED_USERNAME}
  )`

function sortedToolCounts(totals: { tool: WorkspaceTool; count: number | bigint }[]) {
  const byTool = new Map(totals.map(row => [row.tool, Number(row.count)] as const))
  return (Object.keys(workspaceToolNames) as WorkspaceTool[])
    .map(tool => ({ tool, count: byTool.get(tool) ?? 0 }))
    .sort((a, b) => b.count - a.count || workspaceToolNames[a.tool].localeCompare(workspaceToolNames[b.tool], 'en'))
}

async function toolOpenCounts() {
  const totals = await prisma.$queryRaw<{ tool: WorkspaceTool; count: bigint }[]>`
    SELECT tool, COUNT(*) AS count ${toolVisits} GROUP BY tool
  `
  return { view: 'open-counts', counts: sortedToolCounts(totals) }
}

async function liveTools(tx: Transaction, tool: WorkspaceTool | null, requested: number) {
  const now = new Date()
  const openTools = Prisma.sql`${toolVisits} AND v."closedAt" IS NULL`
  const totals = await tx.$queryRaw<{ tool: WorkspaceTool; count: number }[]>`
    SELECT tool, COUNT(DISTINCT COALESCE("userId", "visitorId"))::int AS count
    ${openTools} GROUP BY tool
  `
  const counts = sortedToolCounts(totals)
  const paging = pagination(tool ? counts.find(row => row.tool === tool)?.count ?? 0 : 0, requested)
  const people = paging.total ? await tx.$queryRaw<(ActivityPerson & { lastSeenAt: Date })[]>`
    SELECT ${personColumns}, v."lastSeenAt" FROM (
      SELECT DISTINCT ON (COALESCE("userId", "visitorId")) "userId", "visitorId", "lastSeenAt"
      ${openTools} AND tool = ${tool}
      ORDER BY COALESCE("userId", "visitorId"), "lastSeenAt" DESC, id DESC
    ) v ${personJoin}
    ORDER BY v."lastSeenAt" DESC, COALESCE(v."userId", v."visitorId")
    LIMIT ${pageSize} OFFSET ${(paging.page - 1) * pageSize}
  ` : []
  return { view: 'live', updatedAt: now, counts, people, ...paging }
}

function historySources(view: 'pages' | 'tools', tool: WorkspaceTool | null, action: string) {
  if (view === 'pages') return [Prisma.sql`
    SELECT id, "userId", "visitorId", "pagePath", NULL::text AS tool, 'visited'::text AS action, "createdAt" AS "occurredAt"
    FROM page_visits v WHERE ${hasProfile}
  `]
  const filter = tool ? Prisma.sql`AND tool = ${tool}` : Prisma.empty
  const records: Prisma.Sql[] = []
  if (action !== 'closed') records.push(Prisma.sql`
    SELECT id, "userId", "visitorId", "pagePath", tool, 'opened'::text AS action, "openedAt" AS "occurredAt"
    FROM workspace_tool_visits v WHERE ${hasProfile} ${filter}
  `)
  if (action !== 'opened') records.push(Prisma.sql`
    SELECT id, "userId", "visitorId", "pagePath", tool, 'closed'::text AS action, "closedAt" AS "occurredAt"
    FROM workspace_tool_visits v WHERE "closedAt" IS NOT NULL AND ${hasProfile} ${filter}
  `)
  return records
}

async function history(tx: Transaction, records: Prisma.Sql, requested: number) {
  const [count] = await tx.$queryRaw<{ total: bigint }[]>`SELECT COUNT(*) AS total FROM (${records}) activity`
  const paging = pagination(Number(count.total), requested)
  const rows = await tx.$queryRaw`
    SELECT v.id, v."pagePath", v.tool, v.action, v."occurredAt", ${personColumns} FROM (
      SELECT * FROM (${records}) activity ORDER BY "occurredAt" DESC, id DESC, action
      LIMIT ${pageSize} OFFSET ${(paging.page - 1) * pageSize}
    ) v ${personJoin}
    ORDER BY v."occurredAt" DESC, v.id DESC, v.action
  `
  return { view: 'history', rows, ...paging }
}

function readCursor(value: string) {
  const parts = value.split('|')
  const [direction, timestamp, id, action] = parts
  if (parts.length !== 4 || (direction !== 'older' && direction !== 'newer') || !['visited', 'opened', 'closed'].includes(action)
    || !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id)) return null
  const time = new Date(timestamp)
  if (!Number.isFinite(time.getTime()) || time.toISOString() !== timestamp) return null
  return { direction, time, id, action }
}

type HistoryRow = Omit<ActivityHistory['rows'][number], 'occurredAt'> & { occurredAt: Date }

async function historySlice(db: Transaction, sources: Prisma.Sql[], cursor: ReturnType<typeof readCursor>, page: number, count: boolean) {
  const newer = cursor?.direction === 'newer'
  const order = newer ? Prisma.sql`ASC` : Prisma.sql`DESC`
  // Close sorts after open at the same millisecond for the same tool interval.
  const rank = Prisma.sql`(action = 'closed')`
  const edge = cursor ? Prisma.sql`WHERE ("occurredAt", id, ${rank}) ${newer ? Prisma.sql`>` : Prisma.sql`<`}
    (${cursor.time}::timestamp, ${cursor.id}::uuid, ${cursor.action === 'closed'})` : Prisma.empty
  // Older bookmarks may contain a page number without a cursor.
  const skip = cursor ? 0 : (page - 1) * pageSize
  // Each source has one action and an indexed timestamp. Bound each stream before merging them.
  const candidates = sources.map(source => Prisma.sql`(
    SELECT * FROM (${source}) events ${edge}
    ORDER BY "occurredAt" ${order}, id ${order} LIMIT ${skip + pageSize + 1}
  )`)
  const rows = await db.$queryRaw<HistoryRow[]>`
    SELECT v.id, v."pagePath", v.tool, v.action, v."occurredAt", ${personColumns} FROM (
      SELECT * FROM (${Prisma.join(candidates, ' UNION ALL ')}) activity
      ORDER BY "occurredAt" ${order}, id ${order}, ${rank} ${order} LIMIT ${pageSize + 1} OFFSET ${skip}
    ) v ${personJoin}
    ORDER BY v."occurredAt" ${order}, v.id ${order}, (v.action = 'closed') ${order}
  `
  const more = rows.length > pageSize
  if (more) rows.pop()
  if (newer) rows.reverse()
  const encode = (direction: string, row: HistoryRow) => [direction, row.occurredAt.toISOString(), row.id, row.action].join('|')
  let total = !cursor && page === 1 && !more ? rows.length : null
  if (count && total === null) {
    const [row] = await db.$queryRaw<{ total: bigint }[]>`SELECT COUNT(*) AS total FROM (${Prisma.join(sources, ' UNION ALL ')}) activity`
    total = Number(row.total)
  }
  return {
    view: 'history', rows, total,
    previous: rows.length && (newer ? more : cursor !== null || page > 1) ? encode('newer', rows[0]) : null,
    next: rows.length && (newer || more) ? encode('older', rows[rows.length - 1]) : null,
  }
}

export async function GET(request: NextRequest) {
  try {
    const denied = await authorizeAdmin(request)
    if (denied) return denied
    const params = request.nextUrl.searchParams
    const view = params.get('view') ?? 'pages'
    if (view === 'open-counts') return NextResponse.json(await toolOpenCounts(), { headers })
    if (view === 'menu-pages') return NextResponse.json(await menuPageVisits(), { headers })
    const tool = params.get('tool')
    const action = params.get('action') ?? 'all'
    const page = Number(params.get('page') ?? 1)
    if ((view !== 'pages' && view !== 'tools' && view !== 'live' && view !== 'focus-friends') || (tool !== null && !isWorkspaceTool(tool))
      || !['all', 'opened', 'closed'].includes(action) || !Number.isSafeInteger(page) || page < 1) {
      return NextResponse.json({ error: 'Invalid activity filters.' }, { status: 400, headers })
    }
    if (view === 'focus-friends') {
      const data = await prisma.$transaction(tx => focusFriendsActivity(tx, page), {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      })
      return NextResponse.json(data, { headers })
    }
    if (view !== 'live' && params.get('paging') === 'cursor') {
      const raw = params.get('cursor')
      const cursor = raw ? readCursor(raw) : null
      if ((raw !== null && !cursor) || !Number.isSafeInteger(page * pageSize + 1)) {
        return NextResponse.json({ error: 'Invalid activity cursor.' }, { status: 400, headers })
      }
      const sources = historySources(view, tool, action)
      const data = params.get('count') === '1'
        ? await prisma.$transaction(tx => historySlice(tx, sources, cursor, page, true), { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })
        : await historySlice(prisma, sources, cursor, page, false)
      return NextResponse.json(data, { headers })
    }
    const data = await prisma.$transaction(async tx => {
      if (view === 'live') return liveTools(tx, tool, page)
      return history(tx, Prisma.join(historySources(view, tool, action), ' UNION ALL '), page)
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })
    return NextResponse.json(data, { headers })
  } catch (error) {
    console.error('Could not read workspace activity:', error)
    return NextResponse.json({ error: 'Could not load activity. Please retry.' }, { status: 500, headers })
  }
}
