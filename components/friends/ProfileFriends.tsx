'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import useSWRInfinite from 'swr/infinite'
import { ArrowUpRight, Check, ChevronRight, Clock, UserCheck, UserPlus, Users, X } from 'lucide-react'
import AuthModal from '@/components/AuthModal'
import CommunityDialog from '@/components/CommunityDialog'
import { useI18n } from '@/components/I18nProvider'
import { notifyFriendsChanged } from '@/hooks/useSocket'
import type { ProfileFriendsPage } from '@/lib/friends/types'
import { homeHref } from '@/lib/homeNavigation'
import { communityCopy } from '@/lib/i18n/community'
import { userProfileHref } from '@/lib/userProfile'
import { useAuthStore } from '@/store/useAuthStore'
import { copy, syncFriends } from './friends'
import { Portrait } from './Portrait'
import styles from './ProfileFriends.module.css'

async function loadFriends([url, token]: [string, string | null]): Promise<ProfileFriendsPage> {
  const response = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: 'no-store', signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) throw new Error('Could not load friends')
  return response.json()
}

export default function ProfileFriends({ userId, inBlogs }: { userId: string; inBlogs: boolean }) {
  const { language } = useI18n()
  const t = copy[language]
  const { user, token, isLoading } = useAuthStore()
  const own = user?.id === userId
  const [open, setOpen] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [issue, setIssue] = useState<'error' | 'stale'>()
  const pending = useRef(false)
  const { data, error, mutate, isValidating, setSize } = useSWRInfinite<ProfileFriendsPage>(
    (index: number, previous: ProfileFriendsPage | null): [string, string | null] | null => {
      if (isLoading || (index > 0 && !previous?.nextOffset)) return null
      return [`/api/users/${userId}/friends?offset=${previous?.nextOffset ?? 0}`, user?.isAnonymous ? null : token]
    },
    loadFriends,
    { errorRetryCount: 2 },
  )
  const first = data?.[0]
  const loaded = data?.flatMap(page => page.friends) ?? []
  const friends = Array.from(new Map(loaded.map(friend => [friend.id, friend])).values())
  const more = data?.[data.length - 1]?.nextOffset

  useEffect(() => {
    const refresh = () => { void mutate().catch(() => {}) }
    window.addEventListener('pomo:friends-changed', refresh)
    return () => window.removeEventListener('pomo:friends-changed', refresh)
  }, [mutate])

  async function send(action: 'request' | 'cancel' | 'accept' | 'decline') {
    if (!user || user.isAnonymous || !token) return setAuthOpen(true)
    if (pending.current) return
    pending.current = true
    setSaving(true)
    setIssue(undefined)
    try {
      await syncFriends(token, false, { action, friendId: userId })
      if (useAuthStore.getState().token !== token) return
      notifyFriendsChanged(userId)
    } catch (e) {
      setIssue(e instanceof Error && e.message === 'stale' ? 'stale' : 'error')
    } finally {
      if (useAuthStore.getState().token === token) await mutate().catch(() => {})
      pending.current = false
      setSaving(false)
    }
  }

  const retry = <div className={styles.feedback} role="alert">
    {t.error}
    <button type="button" className="community-button" disabled={isValidating}
      onClick={() => { setIssue(undefined); void mutate().catch(() => {}) }}>{t.retry}</button>
  </div>

  if (!first) return <div className={styles.bar}>
    {error ? retry : <span className="community-muted" role="status">{t.loading}</span>}
  </div>

  const disabled = saving || Boolean(error)
  function actions(relationship: ProfileFriendsPage['relationship']) {
    if (own) return <Link className="community-button" href={homeHref(language) + '?friends=open'}>
      Focus Friends<ArrowUpRight size={15} aria-hidden="true" />
    </Link>
    if (relationship === 'friends') return <span className={styles.connected}>
      <UserCheck size={17} aria-hidden="true" />{t.connected}
    </span>
    if (relationship === 'outgoing') return <>
      <span className={styles.status}><Clock size={15} aria-hidden="true" />{t.pending}</span>
      <button type="button" className="community-icon-button" title={t.cancelRequest} aria-label={t.cancelRequest}
        disabled={disabled} onClick={() => send('cancel')}><X size={16} aria-hidden="true" /></button>
    </>
    if (relationship === 'incoming') return <>
      <span className={styles.request}>{t.incomingRequest}</span>
      <button type="button" className="community-button community-button-primary" disabled={disabled} onClick={() => send('accept')}>
        <Check size={16} aria-hidden="true" />{t.accept}
      </button>
      <button type="button" className="community-button" disabled={disabled} onClick={() => send('decline')}>{t.decline}</button>
    </>
    return <button type="button" className="community-button community-button-primary" disabled={disabled} onClick={() => send('request')}>
      <UserPlus size={16} aria-hidden="true" />{t.addFriend}
    </button>
  }

  const count = first.total.toLocaleString(language)
  return <section className={styles.bar} aria-label={t.friends}>
    {first.total > 0 ? <button type="button" className={styles.preview} onClick={() => setOpen(true)} aria-haspopup="dialog">
      <Users size={17} aria-hidden="true" />
      {t.friends} <span className={styles.count}>{count}</span>
      <span className={styles.faces} aria-hidden="true">
        {first.friends.slice(0, 5).map(friend => <span key={friend.id} title={friend.displayName?.trim() || friend.username}>
          <Portrait person={friend} size={32} />
        </span>)}
      </span>
      <ChevronRight size={16} aria-hidden="true" />
    </button> : <span className={styles.empty}><Users size={17} aria-hidden="true" />{t.emptyProfile}</span>}

    <div className="community-actions" aria-live="polite" aria-busy={saving}>
      {actions(first.relationship)}
    </div>
    {error ? retry : issue && <p className={styles.feedback} role="alert">{t[issue]}</p>}

    <CommunityDialog open={open} title={`${t.friends} · ${count}`} className={styles.dialog}
      dismissOnBackdrop onClose={() => setOpen(false)}>
      <ul>
        {friends.map(friend => {
          const name = friend.displayName?.trim()
          return <li key={friend.id}>
            <Link className={styles.person} prefetch={false} href={userProfileHref(friend) + (inBlogs ? '?view=blogs' : '')}>
              <Portrait person={friend} />
              <span><strong>{name || friend.username}</strong>
                {name && name !== friend.username && <small>@{friend.username}</small>}
              </span>
              {friend.id === user?.id && <small>{t.you}</small>}
              <ChevronRight size={16} aria-hidden="true" />
            </Link>
          </li>
        })}
      </ul>
      {!first.total && <p className="community-muted">{t.emptyProfile}</p>}
      {error ? retry : more != null && <button type="button" className="community-button mt-3 w-full"
        disabled={isValidating} onClick={() => void setSize(size => size + 1).catch(() => {})}>
        {isValidating ? t.loading : communityCopy[language].more}
      </button>}
    </CommunityDialog>
    {authOpen && <AuthModal isOpen onClose={() => setAuthOpen(false)} />}
  </section>
}
