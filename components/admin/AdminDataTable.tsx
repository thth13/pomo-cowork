'use client'

import CountryFlag from '@/components/CountryFlag'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useConnectionStore } from '@/store/useConnectionStore'
import { userProfileHref } from '@/lib/userProfile'
import { isCalendarDate, kyivDate } from '@/lib/conversionPeriod'
import AdminPeriodPicker from './AdminPeriodPicker'
import { useAdminData } from './useAdminData'
import AdminVisitorDetails from './AdminVisitorDetails'
import AdminVisitorDeleteDialog from './AdminVisitorDeleteDialog'
import AdminDeleteDialog from './AdminDeleteDialog'
import { useAuthStore } from '@/store/useAuthStore'
import type { VisitorDetails } from '@/lib/visitorDetails'
import type { DailyVisits } from './AdminVisitorChart'

const AdminVisitorChart = dynamic(() => import('./AdminVisitorChart'), { ssr: false })

export type AdminDataKind = 'directory' | 'chat' | 'wall' | 'habits' | 'visitors' | 'notes'
type Person = { id: string; username: string; isAnonymous: boolean }
type UserRow = Person & { referrer: string | null; countryCode: string | null; createdAt: string; lastSeenAt: string | null; totalMinutes: number; totalPomodoros: number; sessionsCount: number }
type WallRow = { id: string; message: string; createdAt: string; author: Person; profileUser: Person }
type ChatRow = { id: string; username: string; room: { name: string } | null; text: string; createdAt: string }
type HabitRow = { id: string; title: string; startDate: string; archived: boolean; createdAt: string; user: Person; _count: { completions: number } }
type NotesRow = Person & { notesCount: number }
type VisitorAccount = { status: 'registered' | 'guest' | 'existing' | 'unavailable'; user: Person | null }
type VisitorRow = { account: VisitorAccount | null; id: string; ipAddress: string | null; countryCode: string | null; pagePath: string; createdAt: string; details: VisitorDetails | null }
type ListData = {
  rows: (UserRow | ChatRow | WallRow | HabitRow | VisitorRow | NotesRow)[]
  total: number
  page: number
  pageSize: number
  referrers?: string[]
  totalNotes?: number
  dailyVisits?: DailyVisits[]
  accountCounts?: { status: VisitorAccount['status']; visits: number }[]
  landingPages?: { pagePath: string; visits: number }[]
  operatingSystems?: { os: string; visits: number }[]
}
const titles = { directory: 'All users', chat: 'Chat messages', wall: 'Wall messages', habits: 'Habits', visitors: 'New visitors', notes: 'Notes' }
const countryNames = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' })
const countryFlag = (code: string | null) => {
  const normalized = code?.toUpperCase()
  if (!normalized || !/^[A-Z]{2}$/.test(normalized)) return '—'
  const name = countryNames.of(normalized)
  if (!name) return '—'
  const flag = String.fromCodePoint(...Array.from(normalized, letter => 0x1F1E6 + letter.charCodeAt(0) - 65))
  return <CountryFlag flag={flag} name={name} variant="admin" />
}
const date = (value: string | null) => value ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Never'
const person = (user: Person) => <Link prefetch={false} className="admin-person-link" href={userProfileHref(user)}>{user.username}<small>{user.isAnonymous ? 'Guest' : 'Registered'} · {user.id}</small></Link>
const accountLabel = { registered: 'Registered', guest: 'Became guest', existing: 'Signed in to existing account', unavailable: 'Account unavailable' }
const visitorAccount = (account: VisitorAccount | null) => account ? <>
  <span className={`admin-status ${account.status === 'registered' ? 'admin-status-active' : 'admin-status-archived'}`}>{accountLabel[account.status]}</span>
  {account.user && <Link prefetch={false} className="admin-person-link block mt-1.5" href={userProfileHref(account.user)}>{account.user.username}<small>{account.user.id}</small></Link>}
</> : <span className="admin-data-note">No account</span>

export default function AdminDataTable({ kind }: { kind: AdminDataKind }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [localPage, setLocalPage] = useState(1)
  const rawPage = Number(params.get('visitorsPage') ?? 1)
  const page = kind === 'visitors' ? (Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1) : localPage
  const referrer = kind === 'visitors' ? params.get('visitorsReferrer') ?? '' : ''
  const accountParam = params.get('visitorsAccount') ?? ''
  const account = kind === 'visitors' && ['any', 'registered'].includes(accountParam) ? accountParam : ''
  const [referrers, setReferrers] = useState<string[]>([])
  const today = kyivDate()
  const start = kind === 'visitors' ? params.get('visitorsStart') ?? '' : ''
  const end = kind === 'visitors' ? params.get('visitorsEnd') ?? '' : ''
  const hasPeriod = Boolean(start || end)
  const validPeriod = !hasPeriod || (isCalendarDate(start) && isCalendarDate(end) && start <= end && end <= today)
  const periodLabel = hasPeriod ? (start === end ? start : `${start} – ${end}`) : 'All time'
  function navigateVisitors(changes: { visitorsReferrer?: string; visitorsAccount?: string; visitorsStart?: string; visitorsEnd?: string }, nextPage = 1) {
    const next = new URLSearchParams(params.toString())
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    next.set('visitorsPage', String(nextPage))
    router.replace(`${pathname}?${next}${window.location.hash}`, { scroll: false })
  }
  function setPage(nextPage: number) {
    if (kind === 'visitors') navigateVisitors({}, nextPage)
    else setLocalPage(nextPage)
  }
  const [userType, setUserType] = useState('registered')
  const token = useAuthStore(state => state.token)
  const [selectedVisit, setSelectedVisit] = useState<VisitorRow | null>(null)
  const [selectedUser, setSelectedUser] = useState<UserRow | null>(null)
  const [selectedMessage, setSelectedMessage] = useState<ChatRow | null>(null)
  const [messageDeleted, setMessageDeleted] = useState(false)
  const [userDeleted, setUserDeleted] = useState(false)
  const [deleted, setDeleted] = useState(false)
  const refreshButton = useRef<HTMLButtonElement>(null)
  const focusAfterDelete = useRef(false)
  const onlineIds = useConnectionStore(state => state.onlineUserIds)
  const connected = useConnectionStore(state => state.isConnected)
  const body = JSON.stringify({ kind, page, userType, ...(kind === 'visitors' ? { referrer, account, ...(hasPeriod ? { start, end } : {}) } : {}) })
  const { data, error, loading, refresh } = useAdminData<ListData>('/api/admin/data', body, validPeriod)
  useEffect(() => {
    if (data?.referrers) setReferrers(data.referrers)
  }, [data])
  const headingTotal = kind === 'notes' ? data?.totalNotes : data?.total
  const osTotal = data?.operatingSystems?.reduce((sum, row) => sum + row.visits, 0) ?? 0
  const headers = {
    chat: ['Author', 'Chat', 'Message', 'Sent · Kyiv', 'Manage'],
    notes: ['User', 'Saved notes'],
    visitors: ['IP address', 'Account', 'Country', 'Browser / OS', 'Device', 'Landing page', 'Referrer', 'Visited · Kyiv', 'Details', 'Manage'],
    wall: ['Profile wall', 'Message', 'Created · Kyiv'],
    habits: ['Habit', 'Owner', 'Status', 'Start date', 'Completions', 'Created · Kyiv'],
    directory: ['User', 'Country', 'Created · Kyiv', 'Last seen · Kyiv', 'Focus time', 'Pomodoros', 'Sessions', ...(userType === 'anonymous' ? ['Manage'] : [])],
  }[kind]

  useEffect(() => {
    setSelectedVisit(null)
    setSelectedUser(null)
    setSelectedMessage(null)
    setMessageDeleted(false)
    setUserDeleted(false)
    setDeleted(false)
    focusAfterDelete.current = false
  }, [token])

  useEffect(() => {
    if (!loading && focusAfterDelete.current) {
      focusAfterDelete.current = false
      refreshButton.current?.focus({ preventScroll: true })
    }
  }, [loading])

  return <section aria-label={titles[kind]} className={kind === 'notes' ? 'admin-notes' : undefined}>
    <div className="admin-data-toolbar">
      <div><h2>{titles[kind]}{headingTotal !== undefined ? ` · ${headingTotal.toLocaleString('en-US')}` : ''}</h2>
        {kind === 'notes' && <p>Currently saved notes across registered and guest accounts, most notes first.</p>}
        {kind === 'habits' && <p>All active and archived habits, newest first.</p>}
        {kind === 'wall' && <p>All existing profile wall messages, newest first.</p>}
        {kind === 'visitors' && <p>First visits recorded before sign-in, including visits that later led to a guest or registered account.</p>}
        {kind === 'visitors' && <p>Browser and device information is reported or inferred and may be limited. Referrers may be unavailable.</p>}
      </div>
      <button ref={refreshButton} type="button" onClick={refresh} disabled={loading || !validPeriod}>Refresh</button>
    </div>
    {kind === 'directory' && <div className="admin-data-filters" role="group" aria-label="Account type">{['registered', 'anonymous'].map(value => <button type="button" key={value} aria-pressed={userType === value} onClick={() => { setUserType(value); setPage(1) }}>{value === 'registered' ? 'Registered' : 'Unregistered'}</button>)}</div>}
    {kind === 'visitors' && <AdminPeriodPicker key={`${start}:${end}`} id="visitor" label="First visit period" startLabel="Visited from" resetLabel="All time"
      help="Inclusive calendar dates in Kyiv. Choose the same date twice for a single day." start={start} end={end} today={today}
      onApply={(from, through) => navigateVisitors({ visitorsStart: from, visitorsEnd: through })}
      onReset={() => navigateVisitors({ visitorsStart: '', visitorsEnd: '' })} />}
    {kind === 'visitors' && <div className="admin-data-filters admin-referrer-filter">
      <label htmlFor="visitor-account">Account</label>
      <select id="visitor-account" value={account} onChange={event => navigateVisitors({ visitorsAccount: event.target.value })}>
        <option value="">All visitors</option>
        <option value="any">Became guest, registered or signed in</option>
        <option value="registered">Registered only</option>
      </select>
    </div>}
    {kind === 'visitors' && <div className="admin-data-filters admin-referrer-filter">
      <label htmlFor="visitor-referrer">Referrer</label>
      <select id="visitor-referrer" value={referrer} onChange={event => navigateVisitors({ visitorsReferrer: event.target.value })}>
        <option value="">All referrers</option>
        <option value="__any__">Any referrer (not empty)</option>
        <option value="__none__">Direct / unknown referrer</option>
        {referrer && !['__any__', '__none__'].includes(referrer) && !referrers.includes(referrer) && <option value={referrer}>{referrer}</option>}
        {referrers.map(value => <option key={value} value={value}>{value}</option>)}
      </select>
    </div>}
    {(!validPeriod || error) && <p role="alert" className="admin-data-error">{error ?? 'The URL contains an invalid date range. Choose another period.'}</p>}
    {kind === 'visitors' && <div role="status" className="admin-visit-feedback">{deleted ? 'Visit deleted.' : ''}</div>}
    {kind === 'directory' && <div role="status" className="admin-visit-feedback">{userDeleted ? 'Anonymous user deleted.' : ''}</div>}
    {kind === 'chat' && <div role="status" className="admin-visit-feedback">{messageDeleted ? 'Chat message deleted.' : ''}</div>}
    <div className="admin-data-frame" aria-busy={loading}>
      {loading ? <p className="admin-data-state" role="status">Loading {titles[kind].toLowerCase()}…</p> : data ? <>
        <div className="admin-table-scroll" tabIndex={0} role="region" aria-label={`${titles[kind]} table`}>
          <table><caption className="sr-only">{titles[kind]}</caption><thead><tr>{headers.map(header => <th key={header} scope="col">{header}</th>)}</tr></thead>
            <tbody>{data.rows.length === 0 ? <tr><td colSpan={headers.length} className="admin-data-state">No {titles[kind].toLowerCase()} found.</td></tr> : data.rows.map(row => {
              if ('pagePath' in row) return <tr key={row.id}>
                <td>{row.ipAddress || '—'}</td><td>{visitorAccount(row.account)}</td><td>{countryFlag(row.countryCode)}</td>
                <td><div>{[row.details?.browser, row.details?.browserVersion].filter(Boolean).join(' ') || '—'}</div><div className="admin-data-note">{[row.details?.os, row.details?.osVersion].filter(Boolean).join(' ') || '—'}</div></td>
                <td>{row.details?.deviceType || '—'}</td>
                <td className="admin-message-cell">{row.pagePath}</td><td className="admin-message-cell">{row.details?.referrer || '—'}</td>
                <td>{date(row.createdAt)}</td><td><AdminVisitorDetails details={row.details} /></td>
                <td><button type="button" className="community-button admin-visit-delete" aria-label={`Delete visit from ${row.ipAddress || 'unknown IP'} to ${row.pagePath}`} onClick={() => { setDeleted(false); setSelectedVisit(row) }}>Delete</button></td>
              </tr>
              if ('text' in row) return <tr key={row.id}>
                <td>{row.username}</td>
                <td>{row.room?.name ?? 'General chat'}</td>
                <td className="admin-message-cell">{row.text}</td>
                <td>{date(row.createdAt)}</td>
                <td><button type="button" className="community-button admin-visit-delete"
                  aria-label={`Delete chat message by ${row.username}`}
                  onClick={() => { setMessageDeleted(false); setSelectedMessage(row) }}>Delete</button></td>
              </tr>
              if ('message' in row) return <tr key={row.id}><td><div className="admin-wall-participants"><Link prefetch={false} href={userProfileHref(row.author)}>{row.author.username}</Link><span aria-hidden="true">→</span><span className="sr-only">to</span><Link prefetch={false} href={userProfileHref(row.profileUser)}>{row.profileUser.username}</Link></div></td><td className="admin-message-cell">{row.message}</td><td>{date(row.createdAt)}</td></tr>
              if ('title' in row) return <tr key={row.id}><td className="admin-message-cell">{row.title}</td><td>{person(row.user)}</td><td><span className={`admin-status ${row.archived ? 'admin-status-archived' : 'admin-status-active'}`}>{row.archived ? 'Archived' : 'Active'}</span></td><td>{row.startDate}</td><td>{row._count.completions}</td><td>{date(row.createdAt)}</td></tr>
              if ('notesCount' in row) return <tr key={row.id}><td>{person(row)}</td><td>{row.notesCount.toLocaleString('en-US')}</td></tr>
              return <tr key={row.id}><td>{person(row)}{connected && onlineIds[row.id] && <span className="admin-online-status">Online</span>}</td><td>{countryFlag(row.countryCode)}</td><td>{date(row.createdAt)}</td><td>{date(row.lastSeenAt)}</td><td>{Math.floor(row.totalMinutes / 60)}h {row.totalMinutes % 60}m</td><td>{row.totalPomodoros}</td><td>{row.sessionsCount}</td>{userType === 'anonymous' && <td>{row.isAnonymous && <button type="button" className="community-button admin-visit-delete" aria-label={`Delete anonymous user ${row.username}`} onClick={() => { setUserDeleted(false); setSelectedUser(row) }}>Delete</button>}</td>}</tr>
            })}</tbody>
          </table>
        </div>
        <nav className="admin-data-pagination" aria-label={`${titles[kind]} pages`}><span>{data.total ? (data.page - 1) * data.pageSize + 1 : 0}–{Math.min(data.page * data.pageSize, data.total)} of {data.total}{kind === 'notes' ? ' accounts' : ''} · Page {data.page} of {Math.max(1, Math.ceil(data.total / data.pageSize))}</span><div><button type="button" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>Previous</button><button type="button" disabled={data.page * data.pageSize >= data.total} onClick={() => setPage(data.page + 1)}>Next</button></div></nav>
      </> : <p className="admin-data-state">{validPeriod ? 'Use Refresh to try loading this list again.' : 'Choose a valid period to load visits.'}</p>}
    </div>
    {kind === 'visitors' && data?.dailyVisits && <AdminVisitorChart days={data.dailyVisits} period={hasPeriod ? periodLabel : undefined} />}
    {kind === 'visitors' && data?.accountCounts && <section className="mt-6" aria-labelledby="visitor-accounts">
      <div className="admin-data-toolbar"><h2 id="visitor-accounts">Accounts · {periodLabel}</h2></div>
      <div className="admin-data-frame">
        <div className="admin-table-scroll" tabIndex={0} role="region" aria-labelledby="visitor-accounts">
          <table>
            <caption className="sr-only">Visitors who became a guest, registered or signed in, for the selected filters</caption>
            <thead><tr><th scope="col">Account</th><th scope="col">Visitors</th><th scope="col">Share</th></tr></thead>
            <tbody>{data.accountCounts.filter(({ status, visits }) => status !== 'unavailable' || visits > 0).map(({ status, visits }) =>
              <tr key={status}>
                <td>{accountLabel[status]}</td>
                <td>{visits.toLocaleString('en-US')}</td>
                <td>{(data.total ? visits / data.total : 0).toLocaleString('en-US', { style: 'percent', maximumFractionDigits: 2 })}</td>
              </tr>
            )}</tbody>
          </table>
        </div>
      </div>
    </section>}
    {kind === 'visitors' && data?.landingPages && <section className="mt-6" aria-labelledby="visitor-landing-pages">
      <div className="admin-data-toolbar"><h2 id="visitor-landing-pages">Landing pages · {periodLabel}</h2></div>
      <div className="admin-data-frame">
        <div className="admin-table-scroll" tabIndex={0} role="region" aria-labelledby="visitor-landing-pages">
          <table>
            <caption className="sr-only">Landing pages ranked by first visits for the selected filters</caption>
            <thead><tr><th scope="col">Rank</th><th scope="col">Landing page</th><th scope="col" aria-sort="descending">First visits</th></tr></thead>
            <tbody>{data.landingPages.length ? data.landingPages.map(({ pagePath, visits }, index) =>
              <tr key={pagePath}><td>{index + 1}</td><td className="admin-message-cell">{pagePath}</td><td>{visits.toLocaleString('en-US')}</td></tr>
            ) : <tr><td colSpan={3} className="admin-data-state">No landing pages found.</td></tr>}</tbody>
          </table>
        </div>
      </div>
    </section>}
    {kind === 'visitors' && data?.operatingSystems && <section className="mt-6" aria-labelledby="visitor-os">
      <div className="admin-data-toolbar"><h2 id="visitor-os">Operating systems · {periodLabel}</h2></div>
      <div className="admin-data-frame">
        <div className="admin-table-scroll" tabIndex={0} role="region" aria-labelledby="visitor-os">
          <table>
            <caption className="sr-only">First visits by operating system for the selected filters</caption>
            <thead><tr><th scope="col">Operating system</th><th scope="col" aria-sort="descending">First visits</th><th scope="col">Share</th></tr></thead>
            <tbody>{data.operatingSystems.length ? data.operatingSystems.map(({ os, visits }) =>
              <tr key={os}>
                <td>{os}</td>
                <td>{visits.toLocaleString('en-US')}</td>
                <td>{(visits / osTotal).toLocaleString('en-US', { style: 'percent', maximumFractionDigits: 2 })}</td>
              </tr>
            ) : <tr><td colSpan={3} className="admin-data-state">No visits found.</td></tr>}</tbody>
          </table>
        </div>
      </div>
    </section>}
    {selectedMessage && <AdminDeleteDialog key={`${token}:${selectedMessage.id}`} token={token}
      endpoint={`/api/admin/chat/messages?id=${encodeURIComponent(selectedMessage.id)}`}
      subject="chat message" title="Delete chat message?"
      description="This message will be permanently removed from the chat."
      onClose={() => setSelectedMessage(null)} onDeleted={() => {
        setSelectedMessage(null)
        setMessageDeleted(true)
        focusAfterDelete.current = true
        refresh()
      }}>
      <p className="break-words text-sm text-[var(--admin-secondary)]">{selectedMessage.username} · {selectedMessage.room?.name ?? 'General chat'}</p>
      <p className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-sm" dir="auto">{selectedMessage.text}</p>
    </AdminDeleteDialog>}
    {selectedUser && <AdminDeleteDialog key={`${token}:${selectedUser.id}`} token={token}
      endpoint={`/api/admin/users?id=${encodeURIComponent(selectedUser.id)}`} subject="anonymous user" title="Delete anonymous user?"
      description="This anonymous account and its related data, including sessions, tasks, habits and any owned rooms, will be permanently deleted. This cannot be undone."
      onClose={() => setSelectedUser(null)} onDeleted={() => {
        setSelectedUser(null)
        setUserDeleted(true)
        focusAfterDelete.current = true
        if (data) setPage(Math.min(page, Math.max(1, Math.ceil((data.total - 1) / data.pageSize))))
        refresh()
      }}>
      <p className="break-words text-sm text-[var(--admin-secondary)]">{selectedUser.username} · {selectedUser.id}</p>
    </AdminDeleteDialog>}
    {selectedVisit && <AdminVisitorDeleteDialog key={`${token}:${selectedVisit.id}`} visit={selectedVisit} token={token}
      onClose={() => setSelectedVisit(null)} onDeleted={() => {
        setSelectedVisit(null)
        setDeleted(true)
        focusAfterDelete.current = true
        refresh()
      }} />}
  </section>
}
