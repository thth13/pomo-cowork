import { gardenCopy } from './i18n/garden'

export const ACTIVITY_EXCLUDED_USERNAME = 'thth13'

export function shouldRecordPageVisit(pathname: string) {
  return pathname !== '/admin' && !pathname.startsWith('/admin/')
}

// Exact menu destinations. Timer has a localized URL and profiles have a URL per person.
export const menuPages = [
  { path: '/', name: 'Timer' },
  { path: '/projects', name: 'Projects' },
  { path: '/feed', name: 'Blogs' },
  { path: '/projects/public', name: 'Project catalog' },
  { path: '/rooms', name: 'Rooms' },
  { path: '/leaderboard', name: 'Leaderboard' },
  { path: '/statistics', name: 'Statistics' },
  { path: '/habits', name: 'Habits' },
  { path: '/profile', name: 'Profile' },
  { path: '/settings', name: 'Settings' },
] as const

export interface MenuPageVisitSummary {
  pages: { name: typeof menuPages[number]['name']; count: number }[]
}

export const workspaceToolNames = { ...gardenCopy.en.toolLabels, timer: 'Minimal timer' }
export type WorkspaceTool = keyof typeof workspaceToolNames
export const isWorkspaceTool = (value: unknown): value is WorkspaceTool =>
  typeof value === 'string' && Object.hasOwn(workspaceToolNames, value)

export interface ToolReport {
  id: string
  tool: WorkspaceTool
  pagePath: string
  elapsedMs: number
}

export interface ActivityPerson {
  visitorId: string | null
  user: { id: string; username: string; displayName: string | null; isAnonymous: boolean } | null
}

export interface ActivityPagination {
  page: number
  pageSize: number
  total: number
}

export interface ActivityHistory {
  view: 'history'
  total: number | null
  previous: string | null
  next: string | null
  rows: (ActivityPerson & { id: string; action: 'visited' | 'opened' | 'closed'; pagePath: string; tool: WorkspaceTool | null; occurredAt: string })[]
}

export interface ToolOpenCounts {
  view: 'open-counts'
  counts: { tool: WorkspaceTool; count: number }[]
}

export interface LiveToolActivity extends ActivityPagination {
  view: 'live'
  counts: ToolOpenCounts['counts']
  people: (ActivityPerson & { lastSeenAt: string })[]
  updatedAt: string
}
