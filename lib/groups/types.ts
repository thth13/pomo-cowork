import type { GroupPlan, Progress } from './schedule'

export type GroupMember = Progress & {
  key: string
  /** Guests have no public ID. */
  userId: string | null
  username: string
  displayName: string | null
  avatarUrl: string | null
  task: string | null
  me: boolean
  host: boolean
}

export type GroupSession = {
  id: string
  /** Scheduled by Pomo rather than by a person. */
  official: boolean
  title: string | null
  room: { id: string; name: string } | null
  plan: GroupPlan
  goalMinutes: number | null
  members: GroupMember[]
  canCancel: boolean
}

/** A person's own record of focusing in groups. */
export type GroupHistory = {
  ms: number
  sessions: number
  /** Everyone who focused at the same time, guests included. */
  people: number
  /** The latest sessions, oldest first. */
  recent: {
    id: string; title: string | null; startsAt: number; ms: number; others: number; names: string[]
    /** The companion of this session whom the person has met most often. */
    regular: { name: string; sessions: number } | null
  }[]
  companions: { id: string; username: string; displayName: string | null; avatarUrl: string | null; sessions: number; ms: number }[]
  /** Average minutes of focus on days with a group and on other days. */
  days: { group: number; other: number } | null
}

export type GroupList = { sessions: GroupSession[]; serverNow: number }

export type GroupAction =
  | { action: 'join'; task?: string }
  | { action: 'check-in' | 'leave' | 'cancel' }
  | { action: 'task'; task: string }

export type NewGroup = {
  title?: string
  startsAt: number
  minutes: number
  rounds: number
  rest: number
  goalMinutes?: number | null
  roomId?: string | null
  task?: string
}

/**
 * closed: the session is over, or this person has already left or never checked in.
 * busy: another group session or a Focus Friends session is in the way.
 */
export type GroupError = 'closed' | 'busy' | 'full' | 'invalid' | 'language' | 'limit' | 'signin' | 'missing'
