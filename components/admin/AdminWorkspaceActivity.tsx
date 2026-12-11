'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { ChevronDown, ChevronRight } from 'lucide-react'
import useSWR from 'swr'
import { buildAnonymousProfile } from '@/lib/anonymousProfile'
import { announcements } from '@/lib/announcements'
import { userProfileHref } from '@/lib/userProfile'
import {
  isWorkspaceTool, workspaceToolNames,
  type ActivityHistory, type ActivityPagination, type ActivityPerson, type LiveToolActivity, type WorkspaceTool,
} from '@/lib/workspaceActivity'
import { useAuthStore } from '@/store/useAuthStore'
import AdminSettingsChanges from './AdminSettingsChanges'
import { useAdminData } from './useAdminData'

const kyivTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', dateStyle: 'medium', timeStyle: 'medium' })
const formatTime = (value: string) => kyivTime.format(new Date(value))

async function fetchActivity([url, token]: readonly [string, string]): Promise<ActivityHistory | LiveToolActivity> {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 20_000)
  try {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: controller.signal })
    if (!response.ok) throw new Error('Could not load activity. Please retry.')
    return await response.json()
  } finally { window.clearTimeout(timeout) }
}

function Person({ user, visitorId }: ActivityPerson) {
  if (user) return <Link prefetch={false} className="admin-person-link" href={userProfileHref(user)}>
    {user.displayName || user.username}<small>@{user.username}{user.isAnonymous && ' · Guest account'}</small>
  </Link>
  return <span className="admin-activity-guest" title={visitorId ?? undefined}>
    {visitorId ? buildAnonymousProfile(visitorId).username : 'Guest'}<small>Unsigned visitor</small>
  </span>
}

function Pagination({ data, onPage }: { data: ActivityPagination; onPage: (page: number) => void }) {
  return <nav className="admin-data-pagination" aria-label="Activity pages">
    <span>{data.total ? (data.page - 1) * data.pageSize + 1 : 0}–{Math.min(data.page * data.pageSize, data.total)} of {data.total}</span>
    <div>
      <button type="button" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>Previous</button>
      <button type="button" disabled={data.page * data.pageSize >= data.total} onClick={() => onPage(data.page + 1)}>Next</button>
    </div>
  </nav>
}

type AnnouncementClicksData = ActivityPagination & {
  rows: {
    announcementId: string
    createdAt: string | null
    premiumUntil: string | null
    user: NonNullable<ActivityPerson['user']>
  }[]
}

function AnnouncementClicks({ page, onPage }: { page: number; onPage: (page: number) => void }) {
  const { data, loading, error, refresh } = useAdminData<AnnouncementClicksData>(`/api/admin/announcement-clicks?page=${page}`)
  return <section aria-label="Announcement clicks">
    <div className="admin-data-toolbar">
      <div><h2>Announcement clicks</h2><p>Newest first. All times are shown in Kyiv time.</p></div>
      <button type="button" disabled={loading} onClick={refresh}>Refresh</button>
    </div>
    {error && <p role="alert" className="admin-data-error">{error}</p>}
    <div className="admin-data-frame" aria-busy={loading}>
      {loading && <p role="status" className="admin-data-state">Loading announcement clicks…</p>}
      {data && <>
        <div className="admin-table-scroll" tabIndex={0} role="region" aria-label="Announcement click history">
          <table>
            <thead><tr>{['User', 'Announcement', 'Premium granted', 'Time · Kyiv'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{data.rows.length ? data.rows.map(row => <tr key={`${row.user.id}:${row.announcementId}`}>
              <td><Person user={row.user} visitorId={null} /></td>
              <td>{announcements[row.announcementId]?.copy.en.title ?? row.announcementId}</td>
              <td>{row.premiumUntil ? 'Yes' : 'No'}</td>
              <td>{row.createdAt ? <time dateTime={row.createdAt}>{formatTime(row.createdAt)}</time> : 'Unavailable'}</td>
            </tr>) : <tr><td colSpan={4} className="admin-data-state">No announcement clicks recorded yet.</td></tr>}</tbody>
          </table>
        </div>
        <Pagination data={data} onPage={onPage} />
      </>}
    </div>
  </section>
}

function History({ data, tools, firstPage, onCursor, onCount }: {
  data: ActivityHistory; tools: boolean; firstPage: boolean; onCursor: (cursor: string | null) => void; onCount: () => void
}) {
  const columns = tools ? ['User', 'Tool', 'Event', 'Opened on', 'Time · Kyiv'] : ['User', 'Page', 'Time · Kyiv']
  return <>
    <div className="admin-table-scroll" tabIndex={0} role="region" aria-label={tools ? 'Tool event history' : 'Page visit history'}>
      <table>
        <thead><tr>{columns.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{data.rows.length ? data.rows.map(row => <tr key={`${row.id}-${row.action}`}>
          <td><Person {...row} /></td>
          {tools && <><td>{row.tool && workspaceToolNames[row.tool]}</td><td>{row.action === 'opened' ? 'Opened' : 'Closed'}</td></>}
          <td className="admin-beep-id">{row.pagePath}</td>
          <td><time dateTime={row.occurredAt}>{formatTime(row.occurredAt)}</time></td>
        </tr>) : <tr><td colSpan={columns.length} className="admin-data-state">{tools ? 'No tool events match these filters.' : 'No page visits recorded yet.'}</td></tr>}</tbody>
      </table>
    </div>
    <nav className="admin-data-pagination" aria-label="History pages">
      {data.total === null ? <button type="button" onClick={onCount}>Count events</button> : <span>{data.total.toLocaleString('en-US')} events</span>}
      <div>
        {!firstPage && <button type="button" onClick={() => onCursor(null)}>Latest</button>}
        <button type="button" disabled={!data.previous} onClick={() => onCursor(data.previous)}>Previous</button>
        <button type="button" disabled={!data.next} onClick={() => onCursor(data.next)}>Next</button>
      </div>
    </nav>
  </>
}

function OpenTools({ data, selected, selectTool, onPage }: {
  data: LiveToolActivity; selected: WorkspaceTool | null; selectTool: (tool: WorkspaceTool | null) => void; onPage: (page: number) => void
}) {
  return <>
    <div className="admin-live-heading"><span>Tool</span><span>People with it open</span></div>
    <ul className="admin-live-tools">{data.counts.map(({ tool, count }) => {
      const expanded = selected === tool
      const Chevron = expanded ? ChevronDown : ChevronRight
      return <li key={tool}>
        <button type="button" className="admin-live-toggle" aria-expanded={expanded} onClick={() => selectTool(expanded ? null : tool)}>
          <span><Chevron size={16} aria-hidden="true" />{workspaceToolNames[tool]}</span><strong>{count}</strong>
        </button>
        {expanded && <div className="admin-live-detail">
          {data.people.length ? <ul aria-label={`People with ${workspaceToolNames[tool]} open`}>{data.people.map(person =>
            <li key={person.user?.id ?? person.visitorId}><Person {...person} /><time dateTime={person.lastSeenAt}>{formatTime(person.lastSeenAt)}</time></li>
          )}</ul> : <p>Nobody has this tool open.</p>}
          {data.total > data.pageSize && <Pagination data={data} onPage={onPage} />}
        </div>}
      </li>
    })}</ul>
  </>
}

export default function AdminWorkspaceActivity() {
  const token = useAuthStore(state => state.token)
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const tab = params.get('activityTab')
  const tools = tab === 'tools'
  const settingsChanges = tab === 'settings-changes'
  const announcementClicks = tab === 'announcement-clicks'
  const live = tools && params.get('activityView') === 'live'
  const rawTool = params.get('activityTool')
  const tool = isWorkspaceTool(rawTool) ? rawTool : null
  const rawAction = params.get('activityAction')
  const action = rawAction === 'opened' || rawAction === 'closed' ? rawAction : 'all'
  const requested = Number(params.get('activityPage') ?? 1)
  const page = Number.isSafeInteger(requested) && requested > 0 ? requested : 1
  const query = new URLSearchParams({ view: live ? 'live' : tools ? 'tools' : 'pages', page: String(page) })
  const cursor = params.get('activityCursor')
  if (!live) {
    query.set('paging', 'cursor')
    if (cursor) query.set('cursor', cursor)
    if (params.get('activityCount') === '1') query.set('count', '1')
  }
  if (tools && tool) query.set('tool', tool)
  if (tools && !live) query.set('action', action)
  const { data, error, isLoading, isValidating, mutate } = useSWR(token && !settingsChanges && !announcementClicks ? [`/api/admin/workspace-activity?${query}`, token] as const : null, fetchActivity, {
    refreshInterval: 0,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    shouldRetryOnError: false,
  })
  function href(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params.toString())
    next.delete('activityCursor')
    next.delete('activityCount')
    Object.entries(changes).forEach(([key, value]) => { if (value === null) next.delete(key); else next.set(key, value) })
    const search = next.toString()
    return `${pathname}${search ? `?${search}` : ''}#activity`
  }
  const change = (values: Record<string, string | null>) => router.replace(href({ activityPage: null, ...values }), { scroll: false })
  const onPage = (next: number) => change({ activityPage: String(next) })
  return <section aria-label="Workspace activity">
    <nav className="admin-activity-tabs" aria-label="Activity tabs">
      <Link href={href({ activityTab: null, activityPage: null })} replace scroll={false} aria-current={!tools && !settingsChanges && !announcementClicks ? 'page' : undefined}>Page visits</Link>
      <Link href={href({ activityTab: 'tools', activityPage: null })} replace scroll={false} aria-current={tools ? 'page' : undefined}>Tools</Link>
      <Link href={href({ activityTab: 'settings-changes', activityPage: null })} replace scroll={false} aria-current={settingsChanges ? 'page' : undefined}>Settings changes</Link>
      <Link href={href({ activityTab: 'announcement-clicks', activityPage: null })} replace scroll={false} aria-current={announcementClicks ? 'page' : undefined}>Announcement clicks</Link>
    </nav>
    {settingsChanges ? <AdminSettingsChanges /> : announcementClicks ? <AnnouncementClicks page={page} onPage={onPage} /> : <>
      {tools && <div className="admin-data-filters" role="group" aria-label="Tool activity view">
        <button type="button" aria-pressed={!live} onClick={() => change({ activityView: null, activityTool: null })}>Event log</button>
        <button type="button" aria-pressed={live} onClick={() => change({ activityView: 'live', activityTool: null })}>Open now</button>
      </div>}
      <div className="admin-data-toolbar"><div>
        <h2>{live ? 'Open tools' : tools ? 'Tool events' : 'Page visits'}</h2>
        <p>{live ? 'Each person counts once per tool until their browser reports a close. A browser crash can leave a tool listed as open.' : 'Newest first. All times are shown in Kyiv time.'}</p>
        {data?.view === 'live' && <p>Last updated <time dateTime={data.updatedAt}>{formatTime(data.updatedAt)} Kyiv</time></p>}
      </div><button type="button" disabled={isValidating} onClick={() => void mutate()}>Refresh</button></div>
      {tools && !live && <div className="admin-data-filters admin-referrer-filter admin-activity-filters">
        <label>Tool <select value={tool ?? ''} onChange={event => change({ activityTool: event.target.value || null })}>
          <option value="">All tools</option>{Object.entries(workspaceToolNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>Event <select value={action} onChange={event => change({ activityAction: event.target.value })}>
          <option value="all">Opened and closed</option><option value="opened">Opened</option><option value="closed">Closed</option>
        </select></label>
      </div>}
      {error && <p role="alert" className="admin-data-error">Could not load activity. Use Refresh to try again.</p>}
      <div className="admin-data-frame" aria-busy={isLoading}>
        {data?.view === 'live' ? <OpenTools data={data} selected={tool} selectTool={tool => change({ activityTool: tool })} onPage={onPage} />
          : data?.view === 'history' ? <History data={data} tools={tools} firstPage={!cursor && page === 1}
            onCursor={activityCursor => change({ activityCursor })}
            onCount={() => change({ activityCursor: cursor, activityPage: String(page), activityCount: '1' })} />
          : isLoading ? <p role="status" className="admin-data-state">Loading activity…</p> : null}
      </div>
    </>}
  </section>
}
