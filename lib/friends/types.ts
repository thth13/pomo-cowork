export type Group = 'friends' | 'requests' | 'find'
export type Plan = { minutes: number; breaks: number; rest: number }
export const defaultPlan: Plan = { minutes: 25, breaks: 1, rest: 5 }
export type Draft = { friendId: string; plan: Plan }

export type Profile = { id: string; username: string; displayName: string | null; avatarUrl: string | null }
export type ProfileFriendsPage = {
  friends: Profile[]
  total: number
  relationship: 'none' | 'incoming' | 'outgoing' | 'friends'
  nextOffset: number | null
}
export type PublicPair = { members: [Profile, Profile]; resting: boolean; start: number; end: number }
export type Contact = Profile & {
  group: Group
  sent?: boolean
  hidden?: boolean
  busy?: boolean
  task?: string
  sessionId?: string
  endsAt: number
  week: number
  total: number
  streak: number
}

export type Invitation = Draft & {
  id: string
  incoming: boolean
  joinId: string | null
  tracker: boolean
  end: number
  expires: number
}

export type Round = Draft & {
  id: string
  joinId: string | null
  tracker: boolean
  phase: 'focus' | 'break'
  index: number
  start: number
  end: number
  taskId: string | null
  partnerTask?: string
  heart: number
  focusedSeconds: number
  readyUntil: number
  waiting: boolean
  ready: boolean
  partnerReady: boolean
  complete: boolean
  alone: boolean
}

export type FriendsState = {
  people: Contact[]
  round: Round | null
  invitation: Invitation | null
  serverNow: number
}

export type Action =
  | { action: 'request' | 'accept' | 'decline' | 'cancel' | 'remove'; friendId: string }
  | { action: 'invite'; friendId: string; plan: Plan; taskId?: string }
  | { action: 'join'; friendId: string; sessionId: string; taskId?: string }
  | { action: 'start'; id: string; taskId?: string }
  | { action: 'ready' | 'reject' | 'withdraw' | 'heart' | 'leave'; id: string }
  | { action: 'skip'; id: string; end: number }
  | { action: 'task'; id: string; taskId: string | null }

export type Send = (action: Action) => Promise<boolean>
