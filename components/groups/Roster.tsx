import Link from 'next/link'
import { UsersRound } from 'lucide-react'
import { focusedMs, phaseAt, standing } from '@/lib/groups/schedule'
import type { GroupMember, GroupSession } from '@/lib/groups/types'
import { userProfileHref } from '@/lib/userProfile'
import GuestAvatar from '../GuestAvatar'
import { getParticipantIdentity } from '../ParticipantName'
import { Portrait } from '../friends/Portrait'
import { duration, type GroupCopy, type Language } from './copy'
import { usePresence } from './useGroups'
import styles from './groups.module.css'

export function Face({ member, size }: { member: GroupMember; size: number }) {
  return <span className={styles.face} style={{ width: size, height: size }} aria-hidden="true">
    {member.userId ? <Portrait person={member} size={size} /> : <GuestAvatar userId={member.key} />}
  </span>
}

export const nameOf = (member: GroupMember, t: GroupCopy) =>
  member.displayName?.trim() || getParticipantIdentity(member.username, t.guest).displayName

const out = ['left', 'missed']

function stateOf(session: GroupSession, member: GroupMember, now: number, t: GroupCopy) {
  const { plan } = session
  const state = standing(plan, member, now)
  if (state === 'waiting') return member.first > 1 ? t.fromRound(member.first) : t.standing.waiting
  if (state === 'in') {
    const { phase } = phaseAt(plan, now)
    if (phase === 'waiting') return t.ready
    if (phase === 'break') return t.rest
  }
  return t.standing[state]
}

/** Everyone in the session and what they work on. People who left stay listed, below the others. */
export function Roster({ session, now, t, language }: {
  session: GroupSession
  now: number
  t: GroupCopy
  language: Language
}) {
  const { isAway } = usePresence()
  const started = now >= session.plan.startsAt
  const rank = (member: GroupMember) => out.includes(standing(session.plan, member, now)) ? 2 : member.me ? 0 : 1
  // Whoever closed Pomo during the session is simply not here.
  const members = session.members.filter(member => !(started && standing(session.plan, member, now) === 'in' && isAway(member))).sort((a, b) => rank(a) - rank(b))
  return <ul className={styles.roster}>
    {members.map(member => {
      const state = standing(session.plan, member, now)
      const focused = focusedMs(session.plan, member, now)
      const name = member.me ? `${nameOf(member, t)} (${t.you.toLocaleLowerCase(language)})` : nameOf(member, t)
      return <li key={member.key} data-state={state} data-out={out.includes(state) || undefined}>
        <Face member={member} size={36} />
        <span className={styles.who}>
          <strong>{member.userId
            ? <Link href={userProfileHref({ id: member.userId, username: member.username })} prefetch={false}>{name}</Link> : name}
            {member.host && <small>{t.host}</small>}</strong>
          <span title={member.task ?? undefined} data-empty={!member.task || undefined}>{member.task ?? t.noTask}</span>
        </span>
        <span className={styles.state}>{stateOf(session, member, now, t)}
          {started && focused >= 60_000 && <small>{duration(focused, language)}</small>}</span>
      </li>
    })}
  </ul>
}

/** How many people are in a session, on every session of a list. */
export function PeopleCount({ count, label }: { count: number; label: string }) {
  return <span className={styles.count} role="img" aria-label={label} title={label}>
    <UsersRound size={13} aria-hidden="true" />{count}
  </span>
}

export function Faces({ members, size = 28, max = 4 }: { members: GroupMember[]; size?: number; max?: number }) {
  if (!members.length) return null
  return <span className={styles.faces} aria-hidden="true">
    {members.slice(0, max).map(member => <Face key={member.key} member={member} size={size} />)}
    {members.length > max && <span className={styles.more} style={{ height: size, minWidth: size }}>+{members.length - max}</span>}
  </span>
}
