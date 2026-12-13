'use client'

import { createContext, useContext, type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { ArrowRight, Gift, PartyPopper, Sparkles, X } from 'lucide-react'
import useSWR from 'swr'
import { premiumHeaders } from '@/lib/premiumIdentity'
import { announcements } from '@/lib/announcements'
import { getOrCreateAnonymousId } from '@/lib/anonymousUser'
import { hasActiveProAccess } from '@/lib/proAccess'
import { useAuthStore } from '@/store/useAuthStore'
import { useI18n } from '@/components/I18nProvider'
import './announcements.css'

interface Inbox {
  items: { id: string; offer: boolean }[]
  accountHasPro?: boolean
  guestAccess: ReturnType<typeof useAuthStore.getState>['guestAccess']
}

const TimerAnnouncementContext = createContext<((visible: boolean) => void) | null>(null)

export function TimerAnnouncementPresence() {
  const setTimerVisible = useContext(TimerAnnouncementContext)
  useEffect(() => {
    setTimerVisible?.(true)
    return () => setTimerVisible?.(false)
  }, [setTimerVisible])
  return null
}

export default function AnnouncementProvider({ children }: { children: ReactNode }) {
  const [timerVisible, setTimerVisible] = useState(false)
  const loading = useAuthStore(state => state.isLoading)
  const token = useAuthStore(state => state.token)
  const [guest, setGuest] = useState<string | null>(null)
  useEffect(() => {
    try {
      setGuest(!loading && !token && !localStorage.getItem('token') ? getOrCreateAnonymousId() : null)
    } catch {
      setGuest(null)
    }
  }, [loading, token])
  const identity = token ?? guest
  return <TimerAnnouncementContext.Provider value={setTimerVisible}>
    {children}
    {!loading && identity && <AnnouncementInbox key={identity} identity={identity} token={token} timerVisible={timerVisible} />}
  </TimerAnnouncementContext.Provider>
}

function AnnouncementInbox({ identity, token, timerVisible }: { identity: string; token: string | null; timerVisible: boolean }) {
  const { language, t } = useI18n()
  const router = useRouter()
  const pathname = usePathname()
  const user = useAuthStore(state => state.user)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [success, setSuccess] = useState<string | null>(null)
  const inFlight = useRef(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])
  const { data, mutate } = useSWR<Inbox>(['/api/announcements', identity], async () => {
    const response = await fetch('/api/announcements', { headers: premiumHeaders(identity), cache: 'no-store' })
    if (!response.ok) throw new Error('Unable to load announcements')
    return response.json()
  }, {
    refreshInterval: 300000,
    onSuccess(inbox) {
      // Reuse the existing access check to pick up admin changes in an open tab.
      const auth = useAuthStore.getState()
      if (token && token === auth.token && typeof inbox.accountHasPro === 'boolean'
        && inbox.accountHasPro !== hasActiveProAccess(auth.user)) {
        void auth.checkAuth()
      }
    },
  })
  useEffect(() => {
    if (!token && data && !useAuthStore.getState().token) useAuthStore.setState({ guestAccess: data.guestAccess })
  }, [data, token])

  useEffect(() => {
    if (!data?.guestAccess?.proExpiresAt || token) return
    const remaining = new Date(data.guestAccess.proExpiresAt).getTime() - Date.now()
    const timeout = window.setTimeout(() => {
      const access = useAuthStore.getState().guestAccess
      if (access?.id === identity && !hasActiveProAccess(access)) useAuthStore.setState({ guestAccess: null })
      void mutate()
    }, Math.max(0, Math.min(remaining + 1, 2_147_483_647)))
    return () => window.clearTimeout(timeout)
  }, [data?.guestAccess?.proExpiresAt, identity, token, mutate])

  const item = data?.items[0]
  const definition = item && announcements[item.id]
  const copy = definition?.copy[language]
  const offer = item?.offer && !hasActiveProAccess(user) ? definition?.offer?.copy[language] : undefined
  const confirmed = success ? announcements[success] : undefined
  const toast = pathname === confirmed?.href ? confirmed?.offer?.copy[language] : undefined
  const closeToast = useCallback(() => setSuccess(null), [])
  useEffect(() => {
    if (!success) return
    const timeout = window.setTimeout(closeToast, toast ? 8500 : 30000)
    return () => window.clearTimeout(timeout)
  }, [success, toast, closeToast])

  async function respond(action: 'open' | 'dismiss') {
    if (!item || !definition || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setFailed(false)
    try {
      const response = await fetch('/api/announcements', { method: 'POST',
        headers: { ...premiumHeaders(identity, action === 'open'), 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id, action }) })
      if (!response.ok) throw new Error('Unable to save announcement')
      const result = await response.json()
      if (!alive.current || useAuthStore.getState().token !== token) return
      const granted = result.premiumUntil && hasActiveProAccess(result.access) && new Date(result.premiumUntil) > new Date()
      const access = { isPro: result.access.isPro, proExpiresAt: result.access.proExpiresAt }
      const guestAccess = !token && result.action === 'open' && hasActiveProAccess(access) ? { id: identity, ...access } : data?.guestAccess ?? null
      if (token) useAuthStore.setState(state => ({ user: state.user && { ...state.user, ...access } }))
      if (!token) useAuthStore.setState({ guestAccess })
      void mutate(current => ({ items: current?.items.filter(entry => entry.id !== item.id) ?? [], guestAccess }), { revalidate: true })
      if (action === 'open' && result.action === 'open') {
        if (granted) setSuccess(item.id)
        router.push(definition.href)
      }
    } catch {
      if (alive.current) setFailed(true)
    } finally {
      inFlight.current = false
      if (alive.current) setBusy(false)
    }
  }

  if (toast) return <aside className="release-card release-confirmation" data-i18n-ignore>
    <PartyPopper className="release-symbol" size={23} aria-hidden="true" />
    <div role="status"><strong>{toast.success}</strong><p>{toast.detail}</p></div>
    <button className="release-close" aria-label={t.common.close} onClick={closeToast}><X size={16} /></button>
  </aside>
  if (!timerVisible || !copy || !item || success) return null
  return <aside className="release-card release-announcement" aria-label={copy.title} data-i18n-ignore>
    <button type="button" className="release-open" disabled={busy} onClick={() => void respond('open')}>
      <span className="release-emblem"><Sparkles size={22} aria-hidden="true" /></span>
      <span className="release-copy"><strong>{copy.title}</strong><span>{offer?.description ?? copy.description}</span></span>
      <span className="release-action">{offer && <Gift size={17} aria-hidden="true" />}{offer?.action ?? copy.action}<ArrowRight size={16} aria-hidden="true" /></span>
    </button>
    <button type="button" className="release-close" disabled={busy} aria-label={t.common.close} onClick={() => void respond('dismiss')}><X size={16} /></button>
    {failed && <p role="alert">{language === 'es' ? 'No se pudo guardar. Inténtalo de nuevo.' : 'Couldn’t save your choice. Please try again.'}</p>}
  </aside>
}
