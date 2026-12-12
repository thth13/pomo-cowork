import { Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import { authorizeAdmin } from '@/lib/adminRequest'
import { prisma } from '@/lib/db'
import { getEffectiveSessionMinutesSql } from '@/lib/sessionStatsSql'
import {
  MAX_RETENTION_DAYS, retentionDates, retentionPeriod, retentionReport,
  type ActivationRow, type RetentionPeriod, type RetentionRow, type WeeklyRow,
} from '@/lib/retention'

export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'private, no-store' }
const finish = Prisma.sql`COALESCE(s."completedAt", s."endedAt")`
// A manual tracker stop saves elapsed minutes with CANCELLED and zero remaining.
// Older stops retain the remainder of the 24h countdown. Replaced timers and
// abandoned Pomodoros do not qualify merely because they have an end timestamp.
const successful = Prisma.sql`
  s.type IN ('WORK', 'TIME_TRACKING') AND s.duration > 0
  AND ${finish} IS NOT NULL
  AND (
    s.status = 'COMPLETED' OR (
      s.type = 'TIME_TRACKING' AND s.status = 'CANCELLED' AND (
        s."remainingSeconds" = 0 OR (
          s."remainingSeconds" > 0 AND ABS(s.duration * 60 + s."remainingSeconds" - 86400) <= 30
        )
      )
    )
  ) AND (${getEffectiveSessionMinutesSql('s')}) > 0
`

// Database timestamps are UTC without time zone. Resolve each Kyiv midnight
// separately so a DST change never changes which day gets a completion.
function midnight(date: Prisma.Sql) {
  return Prisma.sql`((${date})::timestamp AT TIME ZONE 'Europe/Kyiv' AT TIME ZONE 'UTC')`
}

function retentionRows(period: RetentionPeriod) {
  // One history scan supplies both the true first completion and the two
  // seven-day activity windows, including users who first focused years ago.
  const weekStart = midnight(Prisma.sql`${period.end}::date - 6`)
  const previousWeek = midnight(Prisma.sql`${period.end}::date - 13`)
  return prisma.$queryRaw<{ cohorts: RetentionRow[]; weekly: WeeklyRow[] }[]>`
    WITH history AS (
      SELECT s."userId",
        (MIN(${finish}) AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Kyiv')::date AS d0,
        MAX(${finish}) >= ${weekStart} AS active,
        BOOL_OR(${finish} >= ${previousWeek} AND ${finish} < ${weekStart}) AS prior
      FROM pomodoro_sessions s
      WHERE ${successful}
        AND ${finish} < ${midnight(Prisma.sql`${period.end}::date + 1`)}
      GROUP BY s."userId"
      HAVING MAX(${finish}) >= LEAST(${previousWeek}, ${midnight(Prisma.sql`${period.previousStart}::date`)})
    ), weekly AS (
      SELECT u."isAnonymous" AS guest,
        COUNT(*) FILTER (WHERE h.active AND h.prior)::int AS retained,
        COUNT(*) FILTER (WHERE h.active AND h.d0 >= ${period.end}::date - 6)::int AS newcomers,
        COUNT(*) FILTER (WHERE h.active AND NOT h.prior AND h.d0 < ${period.end}::date - 6)::int AS reactivated,
        COUNT(*) FILTER (WHERE h.prior AND NOT h.active)::int AS inactive
      FROM history h JOIN users u ON u.id = h."userId"
      WHERE h.active OR h.prior
      GROUP BY 1
    ), focus_days AS (
      SELECT f."userId", f.d0,
        (${finish} AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Kyiv')::date - f.d0 AS age,
        BOOL_OR(s."roomId" IS NOT NULL) AS room,
        BOOL_OR(s."workProjectId" IS NOT NULL OR s."projectId" IS NOT NULL OR s."taskRecordId" IS NOT NULL) AS project
      FROM history f
      JOIN pomodoro_sessions s ON s."userId" = f."userId"
      WHERE f.d0 >= ${period.previousStart}::date AND ${successful}
        AND ${finish} >= ${midnight(Prisma.sql`f.d0`)}
        AND ${finish} < ${midnight(Prisma.sql`LEAST(f.d0 + 31, ${period.through}::date + 1)`)}
      GROUP BY 1, 2, 3
    ), outcomes AS (
      SELECT d."userId", d.d0,
        BOOL_OR(d.age = 0 AND d.room) AS room,
        BOOL_OR(d.age = 0 AND d.project) AS project,
        BOOL_OR(d.age = 1) AS d1, BOOL_OR(d.age = 3) AS d3,
        BOOL_OR(d.age = 7) AS d7, BOOL_OR(d.age = 14) AS d14, BOOL_OR(d.age = 30) AS d30,
        BOOL_OR(d.age BETWEEN 1 AND 6) AS repeated,
        COUNT(*) FILTER (WHERE d.age BETWEEN 0 AND 6) >= 3 AS habit,
        BOOL_OR(d.age BETWEEN 7 AND 13) AS week2
      FROM focus_days d GROUP BY 1, 2
    ), segmented AS (
      SELECT o.*, u."isAnonymous" AS guest,
        o.d0 >= ${period.start}::date AND EXISTS (
          SELECT 1 FROM chat_messages m
          WHERE m."userId" = o."userId" AND m.type = 'message'
            AND m."createdAt" >= ${midnight(Prisma.sql`o.d0`)}
            AND m."createdAt" < ${midnight(Prisma.sql`o.d0 + 1`)}
        ) AS chat
      FROM outcomes o JOIN users u ON u.id = o."userId"
    ), cohorts AS (
      SELECT to_char(d0, 'YYYY-MM-DD') AS day, guest, room, chat, project,
        COUNT(*)::int AS people,
        COUNT(*) FILTER (WHERE d1)::int AS d1, COUNT(*) FILTER (WHERE d3)::int AS d3,
        COUNT(*) FILTER (WHERE d7)::int AS d7, COUNT(*) FILTER (WHERE d14)::int AS d14,
        COUNT(*) FILTER (WHERE d30)::int AS d30,
        COUNT(*) FILTER (WHERE repeated)::int AS "repeat",
        COUNT(*) FILTER (WHERE habit)::int AS habit, COUNT(*) FILTER (WHERE week2)::int AS week2
      FROM segmented GROUP BY 1, 2, 3, 4, 5
    )
    SELECT COALESCE((SELECT json_agg(c) FROM cohorts c), '[]'::json) AS cohorts,
           COALESCE((SELECT json_agg(w) FROM weekly w), '[]'::json) AS weekly
  `
}

function activationRows(period: RetentionPeriod) {
  // Account creation is independent of first focus. Include non-starters and
  // distinguish a successful first attempt from a later recovery in days 0–6.
  return prisma.$queryRaw<ActivationRow[]>`
    WITH profiles AS (
      SELECT id, "isAnonymous" AS guest,
        ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Kyiv')::date AS joined
      FROM users
      WHERE "createdAt" >= ${midnight(Prisma.sql`${period.start}::date`)}
        AND "createdAt" < ${midnight(Prisma.sql`${period.end}::date + 1`)}
    ), attempts AS (
      SELECT p.id, p.guest, p.joined + 6 <= ${period.through}::date AS mature,
        s.id IS NOT NULL AS started,
        ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY s."createdAt", s.id) AS attempt,
        (${successful}
          AND ${finish} >= ${midnight(Prisma.sql`p.joined`)}
          AND ${finish} < ${midnight(Prisma.sql`p.joined + 7`)}) AS success
      FROM profiles p
      LEFT JOIN pomodoro_sessions s ON s."userId" = p.id
        AND p.joined + 6 <= ${period.through}::date
        AND s.type IN ('WORK', 'TIME_TRACKING')
        AND s."createdAt" >= ${midnight(Prisma.sql`p.joined`)}
        AND s."createdAt" < ${midnight(Prisma.sql`p.joined + 7`)}
    ), per_profile AS (
      SELECT id, guest, mature, BOOL_OR(started) AS started,
        BOOL_OR(success AND attempt = 1) AS first_try, BOOL_OR(success) AS activated
      FROM attempts GROUP BY id, guest, mature
    )
    SELECT guest,
      COUNT(*) FILTER (WHERE mature)::int AS profiles,
      COUNT(*) FILTER (WHERE NOT mature)::int AS pending,
      COUNT(*) FILTER (WHERE started)::int AS starters,
      COUNT(*) FILTER (WHERE first_try)::int AS "firstTry",
      COUNT(*) FILTER (WHERE activated)::int AS activated
    FROM per_profile GROUP BY guest
  `
}

export async function GET(request: NextRequest) {
  try {
    const denied = await authorizeAdmin(request)
    if (denied) return denied
    const now = new Date()
    const defaults = retentionDates(undefined, now)
    const params = request.nextUrl.searchParams
    const period = retentionPeriod(params.get('start') ?? defaults.start, params.get('end') ?? defaults.end, now)
    if (!period) {
      return NextResponse.json({ error: `Choose up to ${MAX_RETENTION_DAYS} complete days in Kyiv.` }, { status: 400, headers })
    }

    const [[{ cohorts, weekly }], activation] = await prisma.$transaction(
      [retentionRows(period), activationRows(period)],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }
    )
    return NextResponse.json({ ...retentionReport(period, cohorts, activation, weekly), updatedAt: now.toISOString() }, { headers })
  } catch (error) {
    console.error('Admin retention failed:', error)
    return NextResponse.json({ error: 'Could not load retention. Please retry.' }, { status: 500, headers })
  }
}
