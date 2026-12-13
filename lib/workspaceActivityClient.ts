'use client'

import { getAnonymousId } from './anonymousUser'
import { ACTIVITY_EXCLUDED_USERNAME, shouldRecordPageVisit, type ToolReport, type WorkspaceTool } from './workspaceActivity'
import { useAuthStore } from '@/store/useAuthStore'

type Actor = { token: string; visitorId: null } | { token: null; visitorId: string }
type Activity = { kind: 'focus-friends-click'; id: string } | { kind: 'page'; id: string; pagePath: string } | { kind: 'tools'; action: 'open' | 'close'; tools: ToolReport[] }
interface OpenTool {
  actor: Actor
  id: string
  tool: WorkspaceTool
  pagePath: string
  started: number
}

const active = new Set<OpenTool>()
let suspended = false

function activityId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

function activityActor(token: string | null): Actor | null {
  try { token ??= localStorage.getItem('token') } catch { /* Use the in-memory account. */ }
  if (token) {
    const auth = useAuthStore.getState()
    if (auth.token === token && auth.user?.username.toLowerCase() === ACTIVITY_EXCLUDED_USERNAME) return null
    return { token, visitorId: null }
  }
  try {
    const visitorId = getAnonymousId()
    return visitorId ? { token: null, visitorId } : null
  } catch { return null }
}

async function post(actor: Actor, activity: Activity, retries = 2) {
  try {
    const response = await fetch('/api/workspace-activity', {
      method: 'POST', keepalive: true, credentials: 'same-origin', priority: 'low',
      headers: { 'Content-Type': 'application/json', ...(actor.token ? { Authorization: `Bearer ${actor.token}` } : {}) },
      body: JSON.stringify({ ...activity, visitorId: actor.visitorId }),
    })
    if (response.status < 500) return
  } catch { /* Retry a dropped request with the same event identifiers. */ }
  if (retries === 0) return
  const retry = () => { void post(actor, activity, retries - 1) }
  if (navigator.onLine === false) window.addEventListener('online', retry, { once: true })
  else window.setTimeout(retry, 1500 * (3 - retries) + Math.random() * 500)
}

export function recordFocusFriendsClick(token: string | null) {
  const actor = activityActor(token)
  if (actor) void post(actor, { kind: 'focus-friends-click', id: activityId() })
}

export function recordPageVisit(pagePath: string, token: string | null) {
  if (!shouldRecordPageVisit(pagePath)) return
  const actor = activityActor(token)
  if (actor) void post(actor, { kind: 'page', id: activityId(), pagePath })
}

function reportTools(action: 'open' | 'close', entries: OpenTool[]) {
  type Batch = { actor: Actor; tools: ToolReport[] }
  const groups = new Map<string, Batch>()
  for (const entry of entries) {
    const key = entry.actor.token === null ? entry.actor.visitorId : entry.actor.token
    const group: Batch = groups.get(key) ?? { actor: entry.actor, tools: [] }
    group.tools.push({ id: entry.id, tool: entry.tool, pagePath: entry.pagePath, elapsedMs: Math.round(performance.now() - entry.started) })
    groups.set(key, group)
  }
  groups.forEach(({ actor, tools }) => { void post(actor, { kind: 'tools', action, tools }) })
}

// Windows restored or unmounted in the same commit share a request per actor and action.
const pending: { open: OpenTool[]; close: OpenTool[] } = { open: [], close: [] }
function queueTransition(action: 'open' | 'close', entry: OpenTool) {
  const batch = pending[action]
  if (!batch.length) queueMicrotask(() => reportTools(action, batch.splice(0)))
  batch.push(entry)
}

function leavePage() {
  if (suspended) return
  suspended = true
  reportTools('close', Array.from(active))
}

function restorePage() {
  if (!suspended) return
  suspended = false
  active.forEach(entry => {
    entry.id = activityId()
    entry.started = performance.now()
    entry.pagePath = window.location.pathname
  })
  reportTools('open', Array.from(active))
}

export function recordOpenTool(tool: WorkspaceTool, token: string | null) {
  const actor = activityActor(token)
  if (!actor) return
  const entry = { actor, id: activityId(), tool, pagePath: window.location.pathname, started: performance.now() }
  active.add(entry)
  if (active.size === 1) {
    window.addEventListener('pagehide', leavePage)
    window.addEventListener('pageshow', restorePage)
  }
  if (!suspended) queueTransition('open', entry)
  return () => {
    active.delete(entry)
    if (!suspended) queueTransition('close', entry)
    if (active.size) return
    window.removeEventListener('pagehide', leavePage)
    window.removeEventListener('pageshow', restorePage)
    suspended = false
  }
}
