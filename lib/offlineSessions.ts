import { SessionType } from '../types'

/** A session the iOS app ran without a connection, as it stood on the phone. */
export interface OfflineSession {
  id: string
  type: SessionType
  task: string
  /** Minutes. */
  duration: number
  status: 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'CANCELLED'
  originalStartedAt: Date
  /** Moved forward by every pause, like in the database. */
  startedAt: Date
  endedAt: Date | null
  remainingSeconds: number
  workProjectId: string | null
  taskRecordId: string | null
}

const DAY_MS = 86_400_000
const MAX_AGE_MS = 30 * DAY_MS
/** The phone only estimates the server's clock. */
const CLOCK_TOLERANCE_MS = 60_000
const TRACKER_MINUTES = 1440
const LONGEST_COUNTDOWN = 180
const TYPES = new Set<unknown>(Object.values(SessionType))

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

/** New sessions may only bring a random ID; the server names all others. */
export const isClientSessionId = (id: unknown): id is string => typeof id === 'string' && UUID.test(id)

const text = (value: unknown, max: number) => typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null
const date = (value: unknown) => {
  const result = typeof value === 'string' ? new Date(value) : null
  return result && Number.isFinite(result.getTime()) ? result : null
}

/** Returns null for anything that could not have happened on a phone. */
export function parseOfflineSession(value: unknown, now = Date.now()): OfflineSession | null {
  if (!value || typeof value !== 'object') return null
  const input = value as Record<string, unknown>
  const id = text(input.id, 150), task = text(input.task, 500)
  const startedAt = date(input.startedAt), originalStartedAt = date(input.originalStartedAt) ?? startedAt
  const { type, duration, status, remainingSeconds } = input
  if (!id || !task || !startedAt || !originalStartedAt || !TYPES.has(type)) return null
  if (!Number.isInteger(duration) || !Number.isInteger(remainingSeconds)) return null
  const minutes = duration as number, remaining = remainingSeconds as number
  if (type === SessionType.TIME_TRACKING ? minutes !== TRACKER_MINUTES : minutes < 1 || minutes > LONGEST_COUNTDOWN) return null
  if (remaining < 0 || remaining > minutes * 60) return null

  const start = startedAt.getTime(), original = originalStartedAt.getTime()
  if (original < now - MAX_AGE_MS || original > start + CLOCK_TOLERANCE_MS || start > now + CLOCK_TOLERANCE_MS) return null

  let endedAt: Date | null = null
  if (status === 'COMPLETED') {
    // A countdown ends when its time is up, whenever the phone noticed.
    endedAt = new Date(start + minutes * 60_000)
    if (remaining !== 0) return null
  } else if (status === 'CANCELLED') {
    endedAt = date(input.endedAt)
    if (!endedAt || endedAt.getTime() < start - CLOCK_TOLERANCE_MS) return null
    const worked = (minutes * 60 - remaining) * 1000
    if (worked > endedAt.getTime() - original + CLOCK_TOLERANCE_MS) return null
  } else if (status !== 'ACTIVE' && status !== 'PAUSED') {
    return null
  }
  if (endedAt && endedAt.getTime() > now + CLOCK_TOLERANCE_MS) return null

  const isFocus = type === SessionType.WORK || type === SessionType.TIME_TRACKING
  const workProjectId = isFocus ? text(input.workProjectId, 150) : null
  return {
    id, task, type: type as SessionType, duration: minutes, status, originalStartedAt, startedAt, endedAt,
    remainingSeconds: remaining, workProjectId, taskRecordId: workProjectId ? text(input.taskRecordId, 150) : null,
  }
}

interface Recorded { startedAt: Date; endedAt: Date | null; duration: number }

/** Whether focus time was already recorded for these minutes, for example on the website. */
export function overlapsRecorded(session: OfflineSession, recorded: Recorded[]): boolean {
  if (!session.endedAt || session.type === SessionType.SHORT_BREAK || session.type === SessionType.LONG_BREAK) return false
  const start = session.startedAt.getTime(), end = session.endedAt.getTime()
  return recorded.some(other => {
    if (!other.endedAt) return false
    const otherStart = other.startedAt.getTime(), otherEnd = other.endedAt.getTime()
    // An abandoned timer is closed much later and says nothing about that time.
    if (otherEnd > otherStart + other.duration * 60_000 + CLOCK_TOLERANCE_MS) return false
    return Math.min(end, otherEnd) - Math.max(start, otherStart) > CLOCK_TOLERANCE_MS
  })
}
