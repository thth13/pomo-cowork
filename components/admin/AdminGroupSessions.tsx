'use client'

import { useState } from 'react'
import Link from 'next/link'
import { userProfileHref } from '@/lib/userProfile'
import { useAdminData } from './useAdminData'

type Person = {
  user: { id: string; username: string; displayName: string | null; isAnonymous: boolean }
  host: boolean; came: boolean; enteredAt: string | null; leftAt: string | null; minutes: number
}
type GroupSessions = {
  rows: { id: string; title: string | null; official: boolean; room: string | null; startsAt: string; endsAt: string; running: boolean; people: Person[] }[]
  total: number; page: number; pageSize: number
}
const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', dateStyle: 'medium' })
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', timeStyle: 'short' })
const time = (value: string) => <time dateTime={value}>{clock.format(new Date(value))}</time>

export default function AdminGroupSessions() {
  const [page, setPage] = useState(1)
  const { data, loading, error, refresh } = useAdminData<GroupSessions>(`/api/admin/group-sessions?page=${page}`)
  return <section aria-label="Group sessions">
    <div className="admin-data-toolbar">
      <div><h2>Sessions held{data ? ` · ${data.total.toLocaleString('en-US')}` : ''}</h2>
        <p>Newest first. Sessions nobody came to are not listed.</p></div>
      <button type="button" onClick={refresh} disabled={loading}>Refresh</button>
    </div>
    {error && <p role="alert" className="admin-data-error">{error}</p>}
    <div className="admin-data-frame" aria-busy={loading}>
      {loading ? <p className="admin-data-state" role="status">Loading group sessions…</p> : data ? <>
        <div className="admin-table-scroll" tabIndex={0} role="region" aria-label="Group sessions table">
          <table><caption className="sr-only">Group sessions and the people in them</caption>
            <thead><tr>{['When · Kyiv', 'Session', 'People'].map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
            <tbody>{data.rows.length ? data.rows.map(row => {
              const came = row.people.filter(person => person.came)
              const missed = row.people.filter(person => !person.came)
              return <tr key={row.id}>
                <td>{day.format(new Date(row.startsAt))}<br />{time(row.startsAt)}–{time(row.endsAt)}
                  {row.running && <span className="admin-online-status">Running now</span>}</td>
                <td>{row.title ?? 'Group focus session'}<br />
                  <span className="admin-group-note">{[row.official ? 'Hosted by Pomo' : 'Created by a user', row.room].filter(Boolean).join(' · ')}</span></td>
                <td><strong>{came.length} {came.length === 1 ? 'person' : 'people'}</strong>
                  <ul className="admin-group-people">{came.map(person => <li key={person.user.id}>
                    <Link prefetch={false} className="admin-person-link" href={userProfileHref(person.user)}>{person.user.displayName || person.user.username}
                      <small>@{person.user.username}{person.user.isAnonymous && ' · Guest'}{person.host && ' · Host'}</small></Link>
                    <span>{person.enteredAt && <>Checked in {time(person.enteredAt)}</>}{person.leftAt && <> · Left {time(person.leftAt)}</>} · {person.minutes} min of focus</span>
                  </li>)}</ul>
                  {missed.length > 0 && <p className="admin-group-note">Signed up, no check-in: {missed.map(({ user }) => user.displayName || user.username).join(', ')}</p>}
                </td>
              </tr>
            }) : <tr><td colSpan={3} className="admin-data-state">No group session has taken place yet.</td></tr>}</tbody>
          </table>
        </div>
        <nav className="admin-data-pagination" aria-label="Group sessions pages">
          <span>{data.total ? (data.page - 1) * data.pageSize + 1 : 0}–{Math.min(data.page * data.pageSize, data.total)} of {data.total}</span>
          <div><button type="button" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>Previous</button>
            <button type="button" disabled={data.page * data.pageSize >= data.total} onClick={() => setPage(data.page + 1)}>Next</button></div>
        </nav>
      </> : <p className="admin-data-state">Use Refresh to try again.</p>}
    </div>
    <p className="admin-data-note admin-group-foot">Closing the tab is not recorded: such a person counts until the end of the session. Only “Leave the session” sets a leaving time.</p>
  </section>
}
