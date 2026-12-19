import { useEffect, useState } from 'react'
import type { PublicPair } from '@/lib/friends/types'
import { useI18n } from '../I18nProvider'
import { Portrait } from './Portrait'
import { clock, copy, person } from './friends'
import styles from './Entry.module.css'

export function PairCard({ pair, viewer }: { pair: PublicPair; viewer?: string | null }) {
  const { language } = useI18n()
  const t = copy[language]
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [])
  const members = pair.members.map(profile => person(profile, true))
  if (members[1].id === viewer) members.reverse()
  const cardStyle = members[0].id === viewer ? styles.ownPair : 'coworker-tile'
  const names = members.map(member => member.id === viewer ? t.you : member.name).join(' + ')
  const status = pair.resting ? t.rest : t.pair
  return <div className={`${styles.pair} ${cardStyle}`} data-no-translate lang={language} title={`${names} · ${status}`}>
    <span className={styles.portraits} aria-hidden="true">
      {members.map(member => <Portrait key={member.id} person={member} size={28} />)}
    </span>
    <span><strong>{names}</strong><small>{status} · <time>{clock(pair.end - now)}</time></small></span>
  </div>
}
