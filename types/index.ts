export interface User {
  id: string
  email: string
  username: string
  avatarUrl?: string
  displayName?: string | null
  description?: string
  createdAt: string
  isAnonymous?: boolean
  isPro?: boolean
  proExpiresAt?: string | null
  paddleSubscriptionId?: string | null
  paddleCancelAt?: string | null
  lastSeenAt?: string | null
  experience?: number
  currentStreak?: number
  longestStreak?: number
  lastStreakDate?: string | null
  settings?: UserSettings
  supportUnread?: number
}

export interface UserSettings {
  minimalTimer?: boolean
  offline?: boolean
  hideRoomSwitch?: boolean
  hideToolsPanel?: boolean
  hideTimerStats?: boolean
  timerStatsBelow?: boolean
  id: string
  userId: string
  workDuration: number
  shortBreak: number
  longBreak: number
  longBreakAfter: number
  soundEnabled: boolean
  soundVolume: number
  startSound?: string
  stopSound?: string
  notificationsEnabled: boolean
}

export interface PomodoroSession {
  id: string
  userId: string
  user?: User
  roomId?: string | null
  workProjectId?: string | null
  taskRecordId?: string | null
  projectName?: string | null
  projectId?: string | null
  task: string
  duration: number
  type: SessionType
  status: SessionStatus
  startedAt: string
  endedAt?: string
  completedAt?: string
  timeRemaining?: number
  pausedAt?: string
  remainingSeconds?: number
  updatedAt?: string
}

export enum RoomPrivacy {
  PUBLIC = 'PUBLIC',
  PRIVATE = 'PRIVATE',
}

export interface Room {
  id: string
  name: string
  privacy: RoomPrivacy
  ownerId: string
  description?: string
  avatarUrl?: string | null
  backgroundImageUrl?: string | null
  backgroundGradientKey?: string | null
  createdAt: string
  updatedAt: string
  memberCount?: number
  isMember?: boolean
}

export interface RoomMemberUser {
  id: string
  username: string
  avatarUrl?: string
}

export interface RoomMember {
  id: string
  roomId: string
  userId: string
  role: string
  createdAt: string
  user: RoomMemberUser
}

export interface RoomInvite {
  id: string
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED'
  roomId: string
  room: { id: string; name: string }
  inviter: { id: string; username: string; avatarUrl?: string }
}

export interface NotificationItem {
  focusFriend?: { username: string; displayName: string | null; avatarUrl: string | null }
  id: string
  type: 'FOCUS_FRIEND' | 'ROOM_INVITE' | 'WALL_MESSAGE' | 'RANK_UP' | 'MONTHLY_WRAPPED' | 'PREMIUM_GRANTED' | 'PRODUCT_UPDATE'
  title: string
  message: string
  readAt: string | null
  createdAt: string
  roomInviteId: string | null
  roomInvite: RoomInvite | null
  productUpdateId?: string | null
  wrappedMonth?: string | null
  wallMessageId?: string | null
  wallMessage?: {
    id: string
    message: string
    profileUserId: string
    author: { id: string; username: string; avatarUrl?: string }
  } | null
}

export interface RoomStats {
  totalPomodoros: number
  totalFocusMinutes: number
  totalFocusHours?: number
  avgDailyFocusMinutes?: number
  weeklyActivity: Array<{ date: string; hours: number; minutes: number }>
  activityRange: { start: string; end: string }
  topUsers?: Array<{
    id: string
    username: string
    avatarUrl?: string
    hours: number
    totalMinutes: number
    totalPomodoros: number
    experience: number
    isPro: boolean
    rank: number
    contributionPercent: number
  }>
}

export enum SessionType {
  WORK = 'WORK',
  SHORT_BREAK = 'SHORT_BREAK',
  LONG_BREAK = 'LONG_BREAK',
  TIME_TRACKING = 'TIME_TRACKING',
}

export enum SessionStatus {
  ACTIVE = 'ACTIVE',
  PAUSED = 'PAUSED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED'
}

export interface TimerState {
  isRunning: boolean
  timeRemaining: number
  currentSession?: PomodoroSession
  completedSessions: number
}

export interface ActiveSession {
  id: string
  userId: string
  username: string
  avatarUrl?: string
  experience?: number
  isPro?: boolean
  registeredAt?: string | null
  roomId?: string | null
  task: string
  duration: number
  timeRemaining: number
  type: SessionType
  startedAt: string
  status?: SessionStatus
  /** Set when the timer was started on a phone. */
  platform?: 'mobile'
}

export interface SessionStats {
  totalSessions: number
  totalMinutes: number
  todaysSessions: number
  todaysMinutes: number
  weeklyStats: {
    date: string
    sessions: number
    minutes: number
  }[]
  monthlyStats: {
    date: string
    sessions: number
    minutes: number
  }[]
}

export interface ChatReply {
  id: string
  username: string
  text: string
}

export interface ChatMessage {
  replyTo?: ChatReply | null
  id: string
  userId: string | null
  username: string
  avatarUrl?: string
  roomId?: string | null
  text: string
  timestamp: number
  type?: 'message' | 'system'
  action?: {
    type: 'work_start' | 'break_start' | 'long_break_start' | 'timer_stop' | 'session_complete' | 'time_tracking_start'
    duration?: number
    task?: string
  }
}

export interface UserSearchResult {
  id: string
  username: string
  avatarUrl?: string
  createdAt: string
  isOnline: boolean
  rank: number
  stats: {
    totalHours: number
    totalPomodoros: number
  }
}

export interface LeaderboardUser {
  id: string
  username: string
  avatarUrl?: string
  totalHours: number
  totalPomodoros: number
  rank: number
}

export interface ReferralLink {
  id: string
  code: string
  label?: string | null
  isArchived?: boolean
  createdAt: string
  createdBy: {
    id: string
    email: string
  }
  clicksCount: number
  signupsCount: number
  purchasesCount: number
  earnedAmount: number
}

export interface ReferralSignupUser {
  id: string
  email: string
  username: string
  avatarUrl?: string | null
  createdAt: string
}

export interface ReferralSignupEntry {
  signupCreatedAt: string
  user: ReferralSignupUser
}

export enum SubscriptionPlan {
  MONTHLY = 'MONTHLY',
  YEARLY = 'YEARLY',
}

export interface ReferralPurchaseEntry {
  purchaseCreatedAt: string
  subscriptionPlan: SubscriptionPlan
  amount: number
  user: ReferralSignupUser
}

export interface SupportReplyEntry {
  id: string
  message: string
  fromTeam: boolean
  createdAt: string
  readAt: string | null
}

export interface SupportChatEntry {
  id: string
  from: 'user' | 'team'
  message: string
  createdAt: string
}

export interface SupportMessageEntry {
  id: string
  name?: string | null
  email?: string | null
  subject?: string | null
  message: string
  status: string
  createdAt: string
  replies: SupportReplyEntry[]
  user?: {
    id: string
    username: string
    email: string
    avatarUrl?: string | null
    isAnonymous: boolean
  } | null
}

export interface TomatoThrow {
  id: string
  fromUserId: string
  toUserId: string
  fromUsername: string
  timestamp: number
  x?: number
  y?: number
}
