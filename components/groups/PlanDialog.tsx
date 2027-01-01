'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import CommunityDialog from '../CommunityDialog'
import friends from '../friends/FocusFriends.module.css'
import type { GroupCopy } from './copy'
import PlanForm from './PlanForm'
import styles from './groups.module.css'

/** Planning on pages without the drawer. The new session's own page opens. */
export default function PlanDialog({ open, onClose, room, t }: {
  open: boolean
  onClose: () => void
  room?: { id: string; name: string }
  t: GroupCopy
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  return <CommunityDialog open={open} title={t.plan} description={room ? t.roomHint(room.name) : t.publicHint} busy={saving} onClose={onClose}>
    <div className={`${friends.friends} ${styles.planning}`}>
      <PlanForm room={room} onSaving={setSaving} onCreated={session => {
        onClose()
        router.push(`/sessions/${session.id}`)
      }} />
    </div>
  </CommunityDialog>
}
