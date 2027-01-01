import { createHash, timingSafeEqual } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }
const digest = (value: string) => createHash('sha256').update(value).digest()
const crawlers = '\\mbot|bot\\M|crawler|spider|scraper|facebookexternalhit|lighthouse|headlesschrome|phantomjs|playwright|puppeteer|selenium|curl|wget|python-'

function instant(value: string | null) {
  const date = new Date(value ?? '')
  return Number.isFinite(date.getTime()) && date.toISOString() === value ? date : null
}

// Totals for the HutoFlow admin, which shows every project. Returns counts only, never people.
export async function GET(request: NextRequest) {
  const key = process.env.POMO_REPORT_KEY
  if (!key || key.length < 32
    || !timingSafeEqual(digest(request.headers.get('authorization') ?? ''), digest('Bearer ' + key))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
  }
  const params = request.nextUrl.searchParams
  const start = instant(params.get('start')), end = instant(params.get('end')), zone = params.get('zone') ?? ''
  try { new Intl.DateTimeFormat('en', { timeZone: zone }) } catch {
    return NextResponse.json({ error: 'Unknown time zone.' }, { status: 400, headers })
  }
  if (!zone || !start || !end || start >= end || end.getTime() - start.getTime() > 91 * 86_400_000) {
    return NextResponse.json({ error: 'Choose a valid date range.' }, { status: 400, headers })
  }
  try {
    // A session ends after 30 minutes without a new page, as on the other sites. A guest
    // who later signs up stays one person. Timestamps are stored in UTC without a zone.
    const rows = await prisma.$queryRaw<{ day: string | null; sessions: number; people: number }[]>`
      WITH seen AS (
        SELECT COALESCE(v."userId", i."userId", v."visitorId") AS person, v."createdAt" AS at
        FROM page_visits v LEFT JOIN visitor_identities i ON i.id = v."visitorId"
        WHERE v."createdAt" >= ${start}::timestamp - interval '30 minutes' AND v."createdAt" < ${end}::timestamp
        UNION ALL
        SELECT COALESCE(i."userId", g.id), g."createdAt"
        FROM guest_visits g JOIN visitor_identities i ON i.id = g.id
        WHERE g."createdAt" >= ${start}::timestamp - interval '30 minutes' AND g."createdAt" < ${end}::timestamp
      ), bots AS (
        SELECT COALESCE(i."userId", g.id) AS person
        FROM guest_visits g JOIN visitor_identities i ON i.id = g.id
        WHERE g.details->>'deviceType' = 'Bot / crawler' OR g.details->>'userAgent' ~* ${crawlers}
      ), steps AS (
        SELECT person, at, lag(at) OVER (PARTITION BY person ORDER BY at) AS before
        FROM seen WHERE person IS NOT NULL AND NOT EXISTS (SELECT FROM bots b WHERE b.person = seen.person)
      ), sessions AS (
        SELECT person, to_char(at AT TIME ZONE 'UTC' AT TIME ZONE ${zone}, 'YYYY-MM-DD') AS day
        FROM steps WHERE at >= ${start}::timestamp AND (before IS NULL OR at - before > interval '30 minutes')
      )
      SELECT day, COUNT(*)::int AS sessions, COUNT(DISTINCT person)::int AS people
      FROM sessions GROUP BY GROUPING SETS ((day), ()) ORDER BY day
    `
    const total = rows.find(row => row.day === null)
    return NextResponse.json({
      sessions: total?.sessions ?? 0, people: total?.people ?? 0, unidentified: 0,
      days: rows.filter(row => row.day !== null),
    }, { headers })
  } catch (error) {
    console.error('Visit report failed:', error)
    return NextResponse.json({ error: 'Visit report failed.' }, { status: 500, headers })
  }
}
