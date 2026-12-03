import { createCipheriv, createDecipheriv, randomBytes } from 'crypto'
import { prisma } from '@/lib/db'

function encryptionKey() {
  const key = Buffer.from(process.env.TOGGL_ENCRYPTION_KEY ?? '', 'base64')
  if (key.length !== 32) throw new TogglConfigurationError()
  return key
}

export class TogglConfigurationError extends Error {
  constructor() {
    super('Configure TOGGL_ENCRYPTION_KEY')
  }
}

export function encryptTogglToken(token: string, userId: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  cipher.setAAD(Buffer.from(userId))
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64')
}

function decryptToken(value: string, userId: string) {
  const data = Buffer.from(value, 'base64')
  const cipher = createDecipheriv('aes-256-gcm', encryptionKey(), data.subarray(0, 12))
  cipher.setAAD(Buffer.from(userId))
  cipher.setAuthTag(data.subarray(12, 28))
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8')
}

export class TogglError extends Error {
  constructor(readonly status: number, readonly retryAfter: number) {
    super('Toggl request failed')
  }
}

async function requestToggl(token: string, path: string, body?: Record<string, unknown>) {
  const response = await fetch('https://api.track.toggl.com/api/v9' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Basic ' + Buffer.from(token + ':api_token').toString('base64'),
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  })
  if (!response.ok) {
    const quotaReset = response.status === 402 ? response.headers.get('X-Toggl-Quota-Resets-In') : null
    const delay = Number(response.headers.get('Retry-After') ?? quotaReset)
    throw new TogglError(response.status, Number.isFinite(delay) ? delay : 0)
  }
  return response.json()
}

export async function listTogglWorkspaces(token: string): Promise<{ id: string, name: string }[]> {
  const rows = await requestToggl(token, '/me/workspaces')
  return rows.map((row: { id: number, name: string }) => ({ id: String(row.id), name: row.name }))
}

interface TogglProject {
  id: number
  name: string
  active: boolean
  can_track_time?: boolean
}

export async function listTogglProjects(connection: { userId: string, tokenCipher: string, workspaceId: string }) {
  const token = decryptToken(connection.tokenCipher, connection.userId)
  const path = `/workspaces/${encodeURIComponent(connection.workspaceId)}/projects`
  const pageSize = 200
  const projects: TogglProject[] = []

  for (let page = 1; ; page++) {
    const response: TogglProject[] | { items: TogglProject[] | null } | null =
      await requestToggl(token, `${path}?active=true&per_page=${pageSize}&page=${page}`)
    const rows = Array.isArray(response) ? response : response?.items ?? []
    projects.push(...rows)
    if (rows.length < pageSize) break
  }

  return projects.filter(row => row.active && row.can_track_time !== false)
    .map(row => ({ id: String(row.id), name: row.name }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

interface ExportJob {
  togglProjectId: string | null
  sessionId: string
  userId: string
  tokenCipher: string
  workspaceId: string
  attempts: number
  start: Date
  description: string
  seconds: number
}

async function sendExport(job: ExportJob) {
  const token = decryptToken(job.tokenCipher, job.userId)
  // Toggl stores timestamps with second precision.
  const start = new Date(Math.floor(job.start.getTime() / 1000) * 1000)
  if (job.attempts > 1) {
    // A previous POST may have succeeded even if its response was lost.
    const query = new URLSearchParams({
      start_date: new Date(start.getTime() - 1000).toISOString(),
      end_date: new Date(start.getTime() + (job.seconds + 1) * 1000).toISOString(),
    })
    const entries = await requestToggl(token, '/me/time_entries?' + query)
    if (entries.some((entry: { workspace_id: number, project_id?: number | null, start: string, duration: number, description: string }) =>
      String(entry.workspace_id) === job.workspaceId && Date.parse(entry.start) === start.getTime() &&
      (entry.project_id == null ? null : String(entry.project_id)) === job.togglProjectId &&
      entry.duration === job.seconds && entry.description === job.description
    )) return
  }
  await requestToggl(token, '/workspaces/' + job.workspaceId + '/time_entries', {
    workspace_id: Number(job.workspaceId), created_with: 'PomoCowork',
    ...(job.togglProjectId && { project_id: Number(job.togglProjectId) }),
    start: start.toISOString(), duration: job.seconds, description: job.description,
  })
}

export async function flushTogglExports(userId: string, currentSessionId?: string) {
  // Snapshot once so a failed entry gets at most one attempt on this stop.
  const pending = await prisma.togglExport.findMany({
    where: { userId, OR: [{ nextAttempt: null }, { nextAttempt: { lte: new Date() } }] },
    select: { sessionId: true, attempts: true },
    orderBy: [{ start: 'asc' }, { sessionId: 'asc' }],
  })
  const current = pending.findIndex(row => row.sessionId === currentSessionId)
  if (current > 0) pending.unshift(...pending.splice(current, 1))

  for (const row of pending) {
    // Claim only the version we saw. A concurrent stop may already have sent it.
    const [job] = await prisma.$queryRaw<ExportJob[]>`
      UPDATE "toggl_exports" e SET "attempts" = e."attempts" + 1,
        "nextAttempt" = CURRENT_TIMESTAMP + interval '2 minutes'
      FROM "toggl_connections" c
      WHERE e."sessionId" = ${row.sessionId} AND e."attempts" = ${row.attempts}
        AND e."userId" = ${userId} AND c."userId" = e."userId"
        AND (e."nextAttempt" IS NULL OR e."nextAttempt" <= CURRENT_TIMESTAMP)
      RETURNING e.*, c."tokenCipher", c."workspaceId"
    `
    if (!job) continue
    const where = { userId, sessionId: job.sessionId, attempts: job.attempts }
    try {
      await sendExport(job)
    } catch (error) {
      const status = error instanceof TogglError ? error.status : 0
      const retryAfter = error instanceof TogglError ? error.retryAfter : 0
      await prisma.togglExport.updateMany({ where, data: {
        nextAttempt: retryAfter > 0 ? new Date(Date.now() + retryAfter * 1000) : null,
        lastError: status ? 'Toggl HTTP ' + status : 'Connection error',
      } })
      // Leave the rest queued when the service or account is unavailable.
      if (!status || status >= 500 || [401, 402, 429].includes(status)) break
      continue
    }
    await prisma.togglExport.deleteMany({ where })
  }
}
