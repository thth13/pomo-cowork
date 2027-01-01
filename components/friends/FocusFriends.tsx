'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronRight, Flame, Search, Send as SendIcon, UserPlus, X } from 'lucide-react'
import useSWR from 'swr'
import { useConnectionStore } from '@/store/useConnectionStore'
import { useTimerStore } from '@/store/useTimerStore'
import { fetcher } from '@/lib/fetcher'
import { defaultPlan, type Contact, type Draft, type Group, type Invitation, type Profile, type Send } from '@/lib/friends/types'
import { useI18n } from '../I18nProvider'
import { MyPortrait, PixelHeart, Portrait } from './Portrait'
import { clock, copy, formatMinutes, person as toPerson, type Friend } from './friends'
import SessionPlan, { PlanSummary } from './SessionPlan'
import styles from './FocusFriends.module.css'

function Pair({ person, small = false }: { person?: Friend; small?: boolean }) {
  const size = small ? 40 : 60
  return <div className={styles.pair} data-small={small} aria-hidden="true">
    <MyPortrait size={size} />
    {person && <><PixelHeart /><Portrait person={person} size={size} /></>}
  </div>
}

function FriendsSkeleton({ tab, label }: { tab: Group; label: string }) {
  const avatar = <span className={`personal-skeleton-line ${styles.skeletonAvatar}`} />
  return <div role="status">
    <span className="sr-only">{label}</span>
    <div aria-hidden="true">
      {tab === 'friends' && <div className={styles.week}>
        <div className={styles.skeletonText}>
          <span className="personal-skeleton-line" style={{ width: 118, height: 11 }} />
          <span className="personal-skeleton-line" style={{ width: 84, height: 26 }} />
        </div>
        <div className={styles.pair}>{avatar}{avatar}</div>
      </div>}
      <div className={tab === 'requests' ? undefined : styles.group}>
        {tab !== 'requests' && <span className="personal-skeleton-line short" style={{ marginBottom: 11 }} />}
        <ul>
          {[104, 82, 120, 92].map((width, index) => <li className={styles.row} key={index}>
            <div className={styles.person}>
              {avatar}
              <div className={styles.skeletonText}>
                <span className="personal-skeleton-line" style={{ width }} />
                <span className="personal-skeleton-line" style={{ width: '70%', height: 10 }} />
              </div>
            </div>
            {(tab !== 'friends' || index < 2) && <span className={`personal-skeleton-line ${styles.action}`} />}
            {tab === 'requests' && <span className={`personal-skeleton-line ${styles.icon}`} />}
          </li>)}
        </ul>
      </div>
    </div>
  </div>
}

function Avatar({ person, focusing, onlineOnly }: { person: Friend; focusing: boolean; onlineOnly: boolean }) {
  const status = focusing ? 'focus' : person.online ? 'online' : 'away'
  return <span className={styles.avatar} data-status={onlineOnly && !person.online ? undefined : status}>
    <Portrait person={person} />
  </span>
}

export default function FocusFriends({ owner, contacts, invitation, initialDraft, pinned, busy, saving, send, offset, loading, error, retry }: {
  owner: string
  contacts: Contact[]
  invitation?: Invitation | null
  initialDraft?: Draft
  /** Opened on purpose rather than by hovering, so the focus may move here. */
  pinned: boolean
  busy: boolean
  saving: boolean
  send: Send
  offset: number
  loading: boolean
  error: string
  retry: () => void
}) {
  const { language } = useI18n()
  const t = copy[language]
  const connected = useConnectionStore(state => state.isConnected)
  const online = useConnectionStore(state => state.onlineUserIds)
  const people = contacts.map(item => toPerson(item, !!online[item.id], item))
  const [draft, setDraft] = useState(initialDraft)
  const [tab, setTab] = useState<Group>(!draft && contacts.some(item => item.group === 'requests') ? 'requests' : 'friends')
  const [query, setQuery] = useState('')
  const [profile, setProfile] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [now, setNow] = useState(() => Date.now() + offset)
  const content = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const currentTab = useRef<HTMLButtonElement>(null)
  const mayFocus = useRef(pinned)
  mayFocus.current = pinned

  const friends = people.filter(person => person.group === 'friends')
  const requests = people.filter(person => person.group === 'requests')
  const sent = people.filter(person => person.sent)
  const active = friends.filter(person => person.endsAt > now)
  const others = friends.filter(person => person.endsAt <= now).sort((a, b) => Number(b.online) - Number(a.online))
  const joining = !!invitation?.joinId && !invitation.tracker
  const selected = invitation ? people.find(item => item.id === invitation.friendId)
    : friends.find(item => item.id === (draft?.friendId ?? profile))
  const selectedName = selected?.name
  const term = query.trim().replace(/^@/, '')
  const [searchTerm, setSearchTerm] = useState('')
  const { data: matches, error: searchError, mutate: retrySearch } = useSWR<Profile[]>(
    tab === 'find' ? ['/api/friends', owner, searchTerm] : null,
    () => fetcher<Profile[]>('/api/friends?q=' + encodeURIComponent(searchTerm)), { errorRetryCount: 1 })
  const results = matches?.map(match => toPerson(match, !!online[match.id], contacts.find(item => item.id === match.id))) ?? []
  const weekly = friends.reduce((sum, person) => sum + person.week, 0)
  const screen = invitation ? 'waiting' : draft ? 'invite' : profile ? 'profile' : tab
  const task = useTimerStore(state => state.selectedTask)
  const taskId = task?.id

  useEffect(() => {
    setNow(Date.now() + offset)
    const id = window.setInterval(() => setNow(Date.now() + offset), 1000)
    return () => window.clearInterval(id)
  }, [offset])

  useEffect(() => {
    const id = window.setTimeout(() => setSearchTerm(term), 250)
    return () => window.clearTimeout(id)
  }, [term])

  useEffect(() => {
    if (invitation || (!loading && !selectedName)) {
      setDraft(undefined)
      setProfile(null)
      setRemoving(false)
    }
  }, [invitation, loading, selectedName])

  useEffect(() => {
    if (!feedback) return
    const id = window.setTimeout(() => setFeedback(''), 3200)
    return () => window.clearTimeout(id)
  }, [feedback])

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!content.current) return
      content.current.scrollTop = 0
      if (!mayFocus.current) return
      if (screen === 'find') search.current?.focus({ preventScroll: true })
      else if (selectedName) content.current.focus({ preventScroll: true })
      else currentTab.current?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [screen, selectedName, loading])

  const days = (value: number) => `${value} ${value === 1 ? t.day : t.days}`
  function showTab(next: Group) {
    setTab(next)
    setProfile(null)
    setRemoving(false)
    setQuery('')
    setFeedback('')
  }
  async function add(person: Friend) {
    if (!await send({ action: 'accept', friendId: person.id })) return
    showTab('friends')
    setFeedback(`${person.name} ${t.added}`)
  }
  function showProfile(person: Friend) {
    setFeedback('')
    setProfile(person.id)
  }
  function inviteFriend(person: Friend) {
    if (person.sessionId && person.endsAt > now) {
      void send({ action: 'join', friendId: person.id, sessionId: person.sessionId, taskId })
    } else {
      setDraft({ friendId: person.id, plan: defaultPlan })
    }
  }
  function friendAction(person: Friend) {
    const focusing = person.endsAt > now
    if ((!person.online && !focusing) || person.busy) return null
    return <button type="button" disabled={busy || saving} className={focusing ? styles.join : styles.action}
      aria-label={`${focusing ? t.join : t.invite} · ${person.name}`} onClick={() => inviteFriend(person)}>
      <SendIcon size={13} />
      {focusing ? t.join : t.invite}
    </button>
  }
  function personRow(person: Friend) {
    const focusing = person.endsAt > now
    const friend = person.group === 'friends'
    const identity = <>
      <Avatar person={person} focusing={focusing} onlineOnly={tab === 'find'} />
      <span className={styles.identity}>
        <strong>{person.name}{friend && <ChevronRight size={12} aria-hidden="true" />}</strong>
        {friend ? <span className={styles.status}>
          <span>{focusing ? person.task ?? t.focused : person.busy ? t.unavailable : person.online ? t.available : t.offline}</span>
          {focusing && <time>{clock(person.endsAt - now)}</time>}
        </span> : <span>{person.sent ? t.pending : `@${person.username}`}</span>}
      </span>
    </>
    return <li key={person.id} className={styles.row}>
      {friend
        ? <button type="button" className={styles.person} onClick={() => showProfile(person)}>{identity}</button>
        : <div className={styles.person}>{identity}</div>}
      {friend ? friendAction(person) : person.group === 'requests' ? <>
        <button type="button" className={styles.join} disabled={saving} onClick={() => void add(person)}><Check size={14} />{t.accept}</button>
        <button type="button" className={styles.icon} aria-label={`${t.decline} · ${person.name}`} title={t.decline} disabled={saving} onClick={async () => {
          if (await send({ action: 'decline', friendId: person.id })) setFeedback(t.declined)
        }}><X size={16} /></button>
      </> : person.sent ? <button type="button" className={styles.action}
        aria-label={`${t.cancel} · ${person.name}`} disabled={saving} onClick={() => void send({ action: 'cancel', friendId: person.id })}>{t.cancel}</button>
      : <button type="button" className={styles.action} aria-label={`${t.add} · ${person.name}`}
        disabled={saving} onClick={() => void send({ action: 'request', friendId: person.id })}>
        <UserPlus size={15} />{t.add}
      </button>}
    </li>
  }
  function list(title: string, group: Friend[]) {
    return group.length > 0 && <section className={styles.group}>
      <h3>{title} <span>{group.length}</span></h3>
      <ul>{group.map(personRow)}</ul>
    </section>
  }

  return <div className={styles.friends}>
    {!selected && <div className={styles.tabs} role="group" aria-label="Focus Friends">
      {(['friends', 'requests', 'find'] as const).map(id => <button type="button" key={id}
        ref={tab === id ? currentTab : undefined} aria-pressed={tab === id} onClick={() => showTab(id)}>
        {t[id]}{id === 'requests' && requests.length > 0 && <span>{requests.length}</span>}
      </button>)}
    </div>}
    <div className={styles.content} ref={content} tabIndex={-1} aria-label={selectedName ?? t[tab]} role="region">
      {error && <p className={styles.feedback} role="alert">{error}<button type="button" onClick={retry}>{t.retry}</button></p>}
      {loading && !error && !selected && tab !== 'find' && <FriendsSkeleton tab={tab} label={t.loading} />}
      {busy && <p role="status" className={styles.feedback}>{t.busy}</p>}
      {feedback && !selected && <p role="status" className={styles.feedback}><Check size={15} />{feedback}</p>}
      {!loading && !selected && tab === 'friends' && <>
        {friends.length ? <>
          <div className={styles.week}>
            <div><span>{t.week}</span><strong>{formatMinutes(weekly, language)}</strong></div>
            <Pair small person={active[0] ?? friends[0]} />
          </div>
          {list(t.active, active)}
          {list(active.length ? t.others : t.friends, others)}
        </> : <div className={styles.empty}>
          <Pair /><p>{t.noFriends}</p>
          <button type="button" className={styles.primary} onClick={() => showTab('find')}>{t.find}</button>
        </div>}
      </>}
      {!loading && !selected && tab === 'requests' && <>
        {requests.length > 0 && <ul>{requests.map(personRow)}</ul>}
        {list(t.sent, sent)}
        {!requests.length && !sent.length && <div className={styles.empty}><Check size={24} />{t.noRequests}</div>}
      </>}
      {!selected && tab === 'find' && <>
        <label className={styles.search}>
          <Search size={16} aria-hidden="true" />
          <input type="search" ref={search} value={query} maxLength={80} onChange={event => setQuery(event.target.value)}
            aria-label={t.search} placeholder={t.search} autoComplete="off" />
        </label>
        {searchError ? <button className={styles.link} type="button" onClick={() => void retrySearch()}>{t.retry}</button>
          : !matches || term !== searchTerm ? <FriendsSkeleton tab={tab} label={t.loading} />
          : results.length ? list(term ? t.results : t.suggested, results) : <p className={styles.empty}>{t.noMatches}</p>}
      </>}
      {selected && invitation && <div className={styles.waiting}>
        <section className={invitation.incoming ? styles.recipient : undefined}>
          <Pair person={selected} small />
          <strong role="status">{invitation.incoming
            ? `${selected.name} ${joining ? t.wantsToJoin : t.wantsToFocus}`
            : `${t.waiting} ${selected.name}`}</strong>
          <p>{invitation.incoming ? invitation.tracker ? t.switchTracker : joining ? t.switchTimer : t.startTimer
            : joining ? t.stillFocusing(selected.name) : t.waitInvite}</p>
          {joining
            ? <span className={styles.timeLeft}>{t.timeLeft} · <time>{clock(invitation.end - now)}</time></span>
            : <PlanSummary plan={invitation.plan} details />}
          {invitation.incoming && !invitation.joinId && task && <small>{t.taskHint} · {task.title}</small>}
          <small>{t.expires} · {clock(invitation.expires - now)}</small>
          {invitation.incoming ? <div className={styles.reply}>
            <button className={styles.action} type="button" disabled={saving}
              onClick={() => void send({ action: 'reject', id: invitation.id })}>{t.decline}</button>
            <button className={styles.primary} type="button" disabled={busy || saving || invitation.expires <= now}
              onClick={() => void send({ action: 'start', id: invitation.id, taskId })}><Check size={15} />{t.accept}</button>
          </div> : <button className={styles.link} type="button" disabled={saving}
            onClick={() => void send({ action: 'withdraw', id: invitation.id })}>
            <X size={14} />{joining ? t.cancelRequest : t.cancelInvite}
          </button>}
        </section>
      </div>}
      {selected && !invitation && <button className={styles.back} type="button" onClick={() => {
        if (draft) setDraft(undefined)
        else { setProfile(null); setRemoving(false) }
      }}><ArrowLeft size={15} />{t.back}</button>}
      {selected && screen === 'profile' && <div className={styles.profile}>
        <Portrait person={selected} size={60} />
        <h3>{selected.name}</h3><p>@{selected.username}</p>
        <dl className={styles.stats}>
          <div><dt>{t.week}</dt><dd>{formatMinutes(selected.week, language)}</dd></div>
          <div><dt>{t.total}</dt><dd>{formatMinutes(selected.total, language)}</dd></div>
          <div><dt>{t.streak}</dt><dd><Flame size={16} />{days(selected.streak)}</dd></div>
        </dl>
        {(selected.online || selected.endsAt > now || (!connected && !selected.hidden)) && !selected.busy &&
          friendAction({ ...selected, online: true })}
        {removing ? <div className={styles.remove}>
          <p>{t.removeAsk}</p>
          <button type="button" className={styles.action} onClick={() => setRemoving(false)}>{t.cancel}</button>
          <button type="button" className={styles.link} disabled={saving} onClick={async () => {
            if (!await send({ action: 'remove', friendId: selected.id })) return
            showTab('friends')
            setFeedback(t.removed)
          }}>{t.remove}</button>
        </div> : <button type="button" className={styles.link} onClick={() => setRemoving(true)}>{t.remove}</button>}
      </div>}
      {selected && !invitation && draft && <div className={styles.session}>
        <Pair person={selected} small />
        <h3>{t.with} {selected.name}</h3>
        {task && <small>{t.taskHint} · {task.title}</small>}
        <SessionPlan initial={draft.plan} busy={busy || saving}
          onSend={plan => void send({ action: 'invite', friendId: selected.id, plan, taskId })} />
      </div>}
    </div>
  </div>
}
