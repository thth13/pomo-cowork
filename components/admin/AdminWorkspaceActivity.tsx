'use client'

import { BarChart3, BookOpen, CalendarCheck, Settings, Sprout, Timer, Trophy, User, Users } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { workspaceToolIcons } from '@/lib/workspaceToolIcons'
import useSWR from 'swr'
import { buildAnonymousProfile } from '@/lib/anonymousProfile'
import { announcements } from '@/lib/announcements'
import { userProfileHref } from '@/lib/userProfile'
import {
  isWorkspaceTool, workspaceToolNames,
  type ActivityHistory, type ActivityPagination, type ActivityPerson, type LiveToolActivity, type MenuPageVisitSummary, type ToolOpenCounts, type WorkspaceTool,
} from '@/lib/workspaceActivity'
import { useAuthStore } from '@/store/useAuthStore'
import AdminSettingsChanges from './AdminSettingsChanges'
import { useAdminData } from './useAdminData'

const kyivTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', dateStyle: 'medium', timeStyle: 'medium' })
const formatTime = (value: string) => kyivTime.format(new Date(value))

async function fetchActivity<T extends ActivityHistory | LiveToolActivity | ToolOpenCounts>([url, token]: readonly [string, string]): Promise<T> {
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

type FocusFriendsData = ActivityPagination & {
  clicks: number
  starts: number
  rows: {
    id: string
    createdAt: string
    user: NonNullable<ActivityPerson['user']>
    partner: ActivityPerson['user']
  }[]
}

function FocusFriendsActivity({ page, onPage }: { page: number; onPage: (page: number) => void }) {
  const { data, loading, error, refresh } = useAdminData<FocusFriendsData>(`/api/admin/workspace-activity?view=focus-friends&page=${page}`)
  return <section aria-label="Focus Friends">
    <div className="admin-data-toolbar">
      <div><h2>Focus Friends</h2>
        {data && <p>Button clicks · {data.clicks.toLocaleString('en-US')} · Group sessions started · {data.starts.toLocaleString('en-US')}</p>}
      </div>
      <button type="button" disabled={loading} onClick={refresh}>Refresh</button>
    </div>
    {error && <p role="alert" className="admin-data-error">{error}</p>}
    <div className="admin-data-frame" aria-busy={loading}>
      {loading && <p role="status" className="admin-data-state">Loading Focus Friends activity…</p>}
      {data && <>
        <div className="admin-table-scroll" tabIndex={0} role="region" aria-label="Focus Friends history">
          <table>
            <thead><tr>{['User', 'Event', 'Partner', 'Time · Kyiv'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{data.rows.length ? data.rows.map(row => <tr key={row.id}>
              <td><Person user={row.user} visitorId={null} /></td>
              <td>{row.partner ? 'Group session started' : 'Button clicked'}</td>
              <td>{row.partner ? <Person user={row.partner} visitorId={null} /> : '—'}</td>
              <td><time dateTime={row.createdAt}>{formatTime(row.createdAt)}</time></td>
            </tr>) : <tr><td colSpan={4} className="admin-data-state">No Focus Friends activity recorded yet.</td></tr>}</tbody>
          </table>
        </div>
        <Pagination data={data} onPage={onPage} />
      </>}
    </div>
  </section>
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

const menuPageIcons = {
  Timer, Projects: BookOpen, Blogs: Sprout, 'Project catalog': Sprout, Rooms: Users, Leaderboard: Trophy,
  Statistics: BarChart3, Habits: CalendarCheck, Profile: User, Settings,
}

function MenuPageVisits({ pages }: MenuPageVisitSummary) {
  const total = pages.reduce((sum, page) => sum + page.count, 0)
  return <section className="admin-menu-visits admin-tool-board" aria-labelledby="menu-page-visits-title">
    <header>
      <h3 id="menu-page-visits-title">Pages in the menu</h3>
      <span><strong>{total.toLocaleString('en-US')}</strong> total visits</span>
    </header>
    <ul className="admin-tool-grid">{pages.map(({ name, count }) => {
      const Icon = menuPageIcons[name]
      return <li key={name}>
        <div className="admin-tool-card">
          <Icon size={19} aria-hidden="true" /><span>{name}</span>
          <strong>{count.toLocaleString('en-US')}</strong>
        </div>
      </li>
    })}</ul>
    <p>Earlier Timer records cover the Spanish homepage only.</p>
  </section>
}

function OpenCounts({ counts }: ToolOpenCounts) {
  return <div className="admin-table-scroll">
    <table className="admin-open-counts" aria-label="Tool openings">
      <thead><tr><th scope="col">Tool</th><th scope="col">Times opened</th></tr></thead>
      <tbody>{counts.map(({ tool, count }) => {
        const Icon = workspaceToolIcons[tool]
        return <tr key={tool}>
          <td><Icon size={16} aria-hidden="true" />{workspaceToolNames[tool]}</td>
          <td>{count.toLocaleString('en-US')}</td>
        </tr>
      })}</tbody>
    </table>
  </div>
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

function ToolPeople({ tool, count, initialPage }: { tool: WorkspaceTool; count: number; initialPage: number }) {
  const token = useAuthStore(state => state.token)
  const [page, setPage] = useState(initialPage)
  const url = `/api/admin/workspace-activity?view=live&tool=${tool}&page=${page}`
  const { data, error, isLoading, mutate } = useSWR(count > 0 && token ? [url, token] as const : null,
    fetchActivity<LiveToolActivity>, { keepPreviousData: true, revalidateOnFocus: false, shouldRetryOnError: false })
  return <section id={`tool-people-${tool}`} className="admin-tool-people" aria-label={workspaceToolNames[tool]}>
    <h3>{workspaceToolNames[tool]}</h3>
    <div className="admin-tool-table-scroll" aria-busy={isLoading}>
      <table aria-label={`People with ${workspaceToolNames[tool]} open`}>
        <thead><tr><th scope="col">User</th><th scope="col">Last seen · Kyiv</th></tr></thead>
        <tbody>{error ? <tr><td colSpan={2}>
          <span role="alert">Could not load people. <button type="button" onClick={() => void mutate()}>Retry</button></span>
        </td></tr> : data?.people.length ? data.people.map(person =>
          <tr key={person.user?.id ?? person.visitorId}><td><Person {...person} /></td>
            <td><time dateTime={person.lastSeenAt}>{formatTime(person.lastSeenAt)}</time></td></tr>
        ) : <tr><td colSpan={2}>
          {isLoading ? <span role="status">Loading people…</span> : 'Nobody has this tool open.'}
        </td></tr>}</tbody>
      </table>
    </div>
    {data && data.total > data.pageSize && <Pagination data={data} onPage={setPage} />}
  </section>
}

function OpenTools({ data, initialTool, initialPage }: {
  data: LiveToolActivity; initialTool: WorkspaceTool | null; initialPage: number
}) {
  const [selected, setSelected] = useState(initialTool)
  const activeCard = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (!selected) return
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !activeCard.current?.contains(event.target)) setSelected(null)
    }
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (activeCard.current?.contains(document.activeElement)) activeCard.current.querySelector('button')?.focus()
      setSelected(null)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', dismiss)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', dismiss)
    }
  }, [selected])

  return <ul className="admin-tool-grid">{data.counts.map(({ tool, count }) => {
    const Icon = workspaceToolIcons[tool]
    const active = selected === tool
    return <li key={tool} ref={active ? activeCard : undefined}
      onPointerEnter={event => { if (event.pointerType !== 'touch') setSelected(tool) }}
      onPointerLeave={event => {
        if (active && event.pointerType !== 'touch' && !event.currentTarget.contains(document.activeElement)) setSelected(null)
      }}
      onBlur={event => { if (active && !event.currentTarget.contains(event.relatedTarget)) setSelected(null) }}>
      <button type="button" className="admin-tool-card" aria-expanded={active}
        aria-controls={active ? `tool-people-${tool}` : undefined}
        aria-label={`${workspaceToolNames[tool]}, ${count} ${count === 1 ? 'person' : 'people'} with it open`}
        onFocus={() => setSelected(tool)} onClick={() => setSelected(tool)}>
        <Icon size={19} aria-hidden="true" /><span>{workspaceToolNames[tool]}</span>
        <strong>{count.toLocaleString('en-US')}</strong>
      </button>
      {active && <ToolPeople key={data.updatedAt} tool={tool} count={count} initialPage={tool === initialTool ? initialPage : 1} />}
    </li>
  })}</ul>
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
  const focusFriends = tab === 'focus-friends'
  const showPages = !tools && !settingsChanges && !announcementClicks && !focusFriends
  const menuVisits = useAdminData<MenuPageVisitSummary>('/api/admin/workspace-activity?view=menu-pages', undefined, showPages)
  const view = params.get('activityView')
  const hasHistoryFilter = ['activityTool', 'activityAction', 'activityPage', 'activityCursor', 'activityCount'].some(key => params.has(key))
  const live = tools && (view === 'live' || (!view && !hasHistoryFilter))
  const openCounts = tools && view === 'open-counts'
  const toolHistory = tools && !live && !openCounts
  const rawTool = params.get('activityTool')
  const tool = isWorkspaceTool(rawTool) ? rawTool : null
  const rawAction = params.get('activityAction')
  const action = rawAction === 'opened' || rawAction === 'closed' ? rawAction : 'all'
  const requested = Number(params.get('activityPage') ?? 1)
  const page = Number.isSafeInteger(requested) && requested > 0 ? requested : 1
  const query = new URLSearchParams({ view: openCounts ? 'open-counts' : live ? 'live' : tools ? 'tools' : 'pages' })
  const cursor = params.get('activityCursor')
  if (showPages || toolHistory) {
    query.set('page', String(page))
    query.set('paging', 'cursor')
    if (cursor) query.set('cursor', cursor)
    if (params.get('activityCount') === '1') query.set('count', '1')
  }
  if (toolHistory && tool) query.set('tool', tool)
  if (toolHistory) query.set('action', action)
  const { data, error, isLoading, isValidating, mutate } = useSWR(token && (showPages || tools) ? [`/api/admin/workspace-activity?${query}`, token] as const : null, fetchActivity<ActivityHistory | LiveToolActivity | ToolOpenCounts>, {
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
      <Link href={href({ activityTab: null, activityPage: null })} replace scroll={false} aria-current={showPages ? 'page' : undefined}>Page visits</Link>
      <Link href={href({ activityTab: 'tools', activityView: 'live', activityTool: null, activityPage: null })} replace scroll={false} aria-current={tools ? 'page' : undefined}>Tools</Link>
      <Link href={href({ activityTab: 'settings-changes', activityPage: null })} replace scroll={false} aria-current={settingsChanges ? 'page' : undefined}>Settings changes</Link>
      <Link href={href({ activityTab: 'announcement-clicks', activityPage: null })} replace scroll={false} aria-current={announcementClicks ? 'page' : undefined}>Announcement clicks</Link>
      <Link href={href({ activityTab: 'focus-friends', activityPage: null })} replace scroll={false} aria-current={focusFriends ? 'page' : undefined}>Focus Friends</Link>
    </nav>
    {focusFriends ? <FocusFriendsActivity page={page} onPage={onPage} /> : settingsChanges ? <AdminSettingsChanges /> : announcementClicks ? <AnnouncementClicks page={page} onPage={onPage} /> : <>
      {tools && <div className="admin-data-filters" role="group" aria-label="Tool activity view">
        <button type="button" aria-pressed={live} onClick={() => change({ activityView: 'live', activityTool: null })}>Open now</button>
        <button type="button" aria-pressed={openCounts} onClick={() => change({ activityView: 'open-counts', activityTool: null })}>Open counts</button>
        <button type="button" aria-pressed={toolHistory} onClick={() => change({ activityView: 'history', activityTool: null })}>Event log</button>
      </div>}
      <div className="admin-data-toolbar"><div>
        <h2>{live ? 'Open tools' : openCounts ? 'Open counts' : tools ? 'Tool events' : 'Page visits'}</h2>
        <p>{live ? 'Each person counts once per tool until their browser reports a close. A browser crash can leave a tool listed as open.' : openCounts ? 'All recorded openings, including repeat openings by the same person.' : showPages ? 'All recorded visits, including repeat visits.' : 'Newest first. All times are shown in Kyiv time.'}</p>
        {data?.view === 'live' && <p>Last updated <time dateTime={data.updatedAt}>{formatTime(data.updatedAt)} Kyiv</time></p>}
      </div><button type="button" disabled={isValidating || menuVisits.loading} onClick={() => {
        void mutate()
        if (showPages) menuVisits.refresh()
      }}>Refresh</button></div>
      {showPages && <>
        {menuVisits.data && <MenuPageVisits pages={menuVisits.data.pages} />}
        {menuVisits.loading && <p role="status" className="admin-data-state">Loading menu page visits…</p>}
        {menuVisits.error && <p role="alert" className="admin-data-error">Could not load menu page visits. Use Refresh to try again.</p>}
        <div className="admin-data-toolbar"><div><h2>Visit history</h2><p>Newest first. All times are shown in Kyiv time.</p></div></div>
      </>}
      {toolHistory && <div className="admin-data-filters admin-referrer-filter admin-activity-filters">
        <label>Tool <select value={tool ?? ''} onChange={event => change({ activityTool: event.target.value || null })}>
          <option value="">All tools</option>{Object.entries(workspaceToolNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>Event <select value={action} onChange={event => change({ activityAction: event.target.value })}>
          <option value="all">Opened and closed</option><option value="opened">Opened</option><option value="closed">Closed</option>
        </select></label>
      </div>}
      {error && <p role="alert" className="admin-data-error">Could not load activity. Use Refresh to try again.</p>}
      <div className={live ? 'admin-tool-board' : 'admin-data-frame'} aria-busy={isLoading}>
        {data?.view === 'live' ? <OpenTools data={data} initialTool={tool} initialPage={page} />
          : data?.view === 'open-counts' ? <OpenCounts {...data} />
          : data?.view === 'history' ? <History data={data} tools={tools} firstPage={!cursor && page === 1}
            onCursor={activityCursor => change({ activityCursor })}
            onCount={() => change({ activityCursor: cursor, activityPage: String(page), activityCount: '1' })} />
          : isLoading ? <p role="status" className="admin-data-state">Loading activity…</p> : null}
      </div>
    </>}
  </section>
}
