'use client'

import Image from 'next/image'
import Link from 'next/link'
import GuestAvatar from '@/components/GuestAvatar'
import { getParticipantIdentity } from '@/components/ParticipantName'
import { useI18n } from '@/components/I18nProvider'
import { useRoomSessions } from '@/hooks/useRoomSessions'
import { getOrCreateAnonymousId } from '@/lib/anonymousUser'
import { userProfileHref } from '@/lib/userProfile'
import { useAuthStore } from '@/store/useAuthStore'
import { useConnectionStore } from '@/store/useConnectionStore'
import { useFocusPreferencesStore } from '@/store/useFocusPreferencesStore'
import { SessionStatus, SessionType } from '@/types'
import styles from './FlipClock.module.css'

const SHOWN = 5

/** Who else is working in this room right now, under a heading that says so. */
export default function FlipCoworkers() {
  const { language, t } = useI18n()
  const es = language === 'es'
  const offline = useFocusPreferencesStore(state => state.offline)
  const isConnected = useConnectionStore(state => state.isConnected)
  const viewer = useAuthStore(state => state.user?.id) ?? getOrCreateAnonymousId()
  const { sessions, pairs } = useRoomSessions()
  if (offline) return null

  const people = [
    ...sessions.filter(session => session.status !== SessionStatus.PAUSED && (session.type === SessionType.WORK || session.type === SessionType.TIME_TRACKING))
      .map(({ userId, username, avatarUrl }) => ({ id: userId, username, avatarUrl })),
    ...pairs.filter(pair => !pair.resting).flatMap(pair => pair.members)
      .map(({ id, username, avatarUrl }) => ({ id, username, avatarUrl })),
  ].filter(person => person.id !== viewer)
    .map(person => ({ ...person, ...getParticipantIdentity(person.username, t.activeSessions.guest) }))

  const heading = <p className={styles.peopleHeading}>{es ? 'Trabajando contigo ahora' : 'Working with you now'}</p>

  if (!people.length) return <div className={styles.people}><div className={styles.peopleText}>
    {heading}
    <p>{!isConnected ? (es ? 'Conectando…' : 'Connecting…') : (es ? 'Nadie más por ahora' : 'No one else yet')}</p>
  </div></div>

  const [first, second] = people.map(person => person.displayName)
  const others = people.length - 2
  const summary = people.length === 1 ? first
    : people.length === 2 ? `${first} ${es ? 'y' : 'and'} ${second}`
      : es ? `${first}, ${second} y ${others} más`
        : `${first}, ${second} and ${others} ${others === 1 ? 'other' : 'others'}`

  return <div className={styles.people}>
    <ul className={styles.avatars}>
      {people.slice(0, SHOWN).map(person => <li key={person.id}>
        <Link href={userProfileHref(person)} title={person.displayName} aria-label={person.displayName}>
          {person.avatarUrl ? <Image src={person.avatarUrl} alt="" width={32} height={32} />
            : person.isGuest ? <GuestAvatar userId={person.id} /> : <span aria-hidden="true">{person.displayName.slice(0, 1).toUpperCase()}</span>}
        </Link>
      </li>)}
    </ul>
    <div className={styles.peopleText}>
      {heading}
      <p>{summary}</p>
    </div>
  </div>
}
