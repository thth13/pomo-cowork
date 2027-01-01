'use client'

import { useCallback, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { UsersRound } from 'lucide-react'
import { useAuthStore } from '@/store/useAuthStore'
import { useI18n } from '../I18nProvider'
import NotificationToast from '../NotificationToast'
import { groupCopy } from './copy'
import { dueReminder } from './useGroups'

/** Calls a member back to the group from pages that show neither the home timer nor the session. */
export default function GroupReminder() {
  const pathname = usePathname()
  const router = useRouter()
  const { language } = useI18n()
  const t = groupCopy[language]
  const owner = useAuthStore(state => state.user?.id ?? 'guest')
  const enabled = pathname !== '/' && pathname !== '/es' && !pathname.startsWith('/sessions') && !pathname.startsWith('/admin')
  const [due, setDue] = useState<{ id: string; round: number } | null>(null)
  const [dismissed, setDismissed] = useState<string>()
  const key = due && `${due.id}:${due.round}`

  useEffect(() => {
    if (!enabled) return setDue(null)
    const check = () => setDue(current => {
      const next = dueReminder(owner)
      return next?.id === current?.id && next?.round === current?.round ? current : next
    })
    check()
    const timer = window.setInterval(check, 5000)
    return () => window.clearInterval(timer)
  }, [enabled, owner])

  const close = useCallback(() => setDismissed(key ?? undefined), [key])
  return <NotificationToast variant="product-update" isVisible={!!due && key !== dismissed} onClose={close} duration={0}
    notificationKey={key ?? undefined} title={t.session} message={t.callBack} description={t.callBackHint}
    icon={<UsersRound size={26} aria-hidden="true" />} accent="var(--pixel-growth)"
    action={<button type="button" className="wrapped-toast-action" onClick={() => { close(); if (due) router.push(`/sessions/${due.id}`) }}>{t.open} →</button>} />
}
