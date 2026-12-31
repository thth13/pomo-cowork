'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useConnectionStore } from '@/store/useConnectionStore'
import { userProfileHref } from '@/lib/userProfile'
import { useAdminData } from './useAdminData'

type OnlineUser = { id: string; username: string; isAnonymous: boolean }
type OnlinePage = { rows: OnlineUser[]; total: number; page: number; pageSize: number }

const REFRESH_MS = 60_000
// Lets the full presence list arrive after connecting, before the first request.
const FIRST_LOAD_MS = 500

/** Online account IDs, updated at most once a minute and only while the tab is visible. */
function useOnlineIds(connected: boolean) {
  const live = useConnectionStore(state => state.onlineUserIds)
  const [ids, setIds] = useState<string[]>([])
  const updatedAt = useRef(0)
  useEffect(() => {
    if (!connected) {
      updatedAt.current = 0
      setIds([])
      return
    }
    const next = Object.keys(live).sort()
    if (!next.length && !updatedAt.current) return
    const dueAt = updatedAt.current ? updatedAt.current + REFRESH_MS : Date.now() + FIRST_LOAD_MS
    let done = false
    const update = () => {
      if (done || document.hidden || Date.now() < dueAt) return
      done = true
      updatedAt.current = Date.now()
      setIds(next)
    }
    // A small margin keeps an early timer from missing the due time.
    const timer = window.setTimeout(update, Math.max(0, dueAt - Date.now()) + 20)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [connected, live])
  return ids
}

export default function AdminOnlinePanel() {
  const [page, setPage] = useState(1)
  const connected = useConnectionStore(state => state.isConnected)
  const onlineIds = useOnlineIds(connected)
  const anonymousCount = useConnectionStore(state => state.anonymousOnlineCount)
  const { data, error, loading, refresh } = useAdminData<OnlinePage>('/api/admin/data', JSON.stringify({
    kind: 'online', page, compact: true, onlineIds,
  }), connected && onlineIds.length > 0)

  return <section className="admin-online-panel" aria-label="Online users">
    <div className="admin-online-panel-heading">
      <h2>Online users{data && <span>{data.total}</span>}</h2>
      <span className="admin-data-note">Updates every minute</span>
    </div>
    <div className="admin-online-panel-body" aria-busy={loading}>
      {!connected ? <p role="status">Reconnecting to live presence…</p>
        : error ? <div role="alert"><p>{error}</p><button type="button" onClick={refresh}>Retry</button></div>
        : loading ? <p role="status">Loading online users…</p>
        : data?.rows.length ? <ul>{data.rows.map(user => <li key={user.id}>
          <Link prefetch={false} href={userProfileHref(user)} title={user.username}>
            <span className="admin-online-initial" aria-hidden="true">{user.username.slice(0, 1).toUpperCase()}<i /></span>
            <span className="admin-online-name">{user.username}<small>{user.isAnonymous ? 'Guest · Online' : 'Online'}</small></span>
          </Link>
        </li>)}</ul> : <p>No accounts are online right now.</p>}
    </div>
    {data && data.total > data.pageSize && <nav className="admin-data-pagination" aria-label="Online users pages">
      <span>Page {data.page} of {Math.ceil(data.total / data.pageSize)}</span><div>
        <button type="button" disabled={loading || data.page <= 1} onClick={() => setPage(data.page - 1)}>Previous</button>
        <button type="button" disabled={loading || data.page * data.pageSize >= data.total} onClick={() => setPage(data.page + 1)}>Next</button>
      </div>
    </nav>}
    {connected && <p className="admin-online-panel-note">
      {data && data.total > data.rows.length ? `Showing ${(data.page - 1) * data.pageSize + 1}–${Math.min(data.page * data.pageSize, data.total)} of ${data.total} accounts. ` : ''}
      {anonymousCount > 0 ? `${anonymousCount} anonymous visitors online` : ''}
    </p>}
  </section>
}
