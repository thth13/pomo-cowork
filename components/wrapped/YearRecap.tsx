'use client'

import dynamic from 'next/dynamic'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Sparkles } from 'lucide-react'
import { useI18n } from '@/components/I18nProvider'
import CommunityDialog from '@/components/CommunityDialog'
import NotificationToast from '@/components/NotificationToast'
import { useAuthStore } from '@/store/useAuthStore'
import { yearCopy } from '@/lib/i18n/yearWrapped'
import { wrappedCopy } from '@/lib/i18n/wrapped'
import { calendarDate } from '@/lib/calendar'
import type { YearReport } from '@/lib/wrapped/year'

const YearViewer = dynamic(() => import('./YearViewer'), { ssr: false })
const YearContext = createContext<{ open: () => void; busy: boolean } | null>(null)

export function YearRecapButton() {
  const { language } = useI18n()
  const copy = yearCopy[language]
  const year = useContext(YearContext)
  if (!year) return null
  return <button type="button" className="year-invite" onClick={year.open} disabled={year.busy} data-no-translate>
    <Sparkles size={21} aria-hidden="true" /><b>{copy.title}</b>
    <span>{year.busy ? copy.loading : copy.open}</span><ArrowRight size={18} aria-hidden="true" />
  </button>
}

type Result = { owner: string; state: 'loading' | 'error' | 'empty' } | { owner: string; state: 'ready'; report: YearReport }

export function YearRecapProvider({ children }: { children: ReactNode }) {
  const { token, user, isLoading } = useAuthStore()
  const { language } = useI18n()
  const copy = yearCopy[language], common = wrappedCopy[language]
  const owner = !isLoading && user && !user.isAnonymous && token ? user.id : null
  const key = 'pomo:wrapped:2026:invited:' + owner
  const [invite, setInvite] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const pending = useRef<AbortController>()
  const dismiss = useCallback(() => setInvite(null), [])
  const load = useCallback(async (check: boolean, signal: AbortSignal) => {
    const query = new URLSearchParams({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' })
    if (check) query.set('check', '1')
    const response = await fetch('/api/wrapped/2026?' + query, {
      headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal,
    })
    if (!response.ok) throw new Error('2026 Wrapped unavailable')
    return await response.json() as { available?: boolean; report?: YearReport | null }
  }, [token])

  useEffect(() => {
    setResult(null)
    dismiss()
    if (!owner) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    let eligible = false
    const check = async () => {
      const today = calendarDate(new Date())
      if (today < '2026-12-31' || today > '2027-01-15') return
      try {
        if (localStorage.getItem(key)) return
        if (!eligible) eligible = !!(await load(true, controller.signal)).available
        if (!eligible || controller.signal.aborted || localStorage.getItem(key)) return
        if (document.hidden || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]:not([hidden]), .rank-toast')) {
          timer = setTimeout(check, 5000)
          return
        }
        localStorage.setItem(key, '1')
        setInvite(owner)
      } catch { /* The archive remains available without browser storage or an invitation. */ }
    }
    timer = setTimeout(check, 3500)
    return () => {
      clearTimeout(timer)
      controller.abort()
      pending.current?.abort()
    }
  }, [owner, key, load, dismiss])

  const open = async () => {
    if (!owner || pending.current) return
    const request = new AbortController()
    pending.current = request
    const timeout = setTimeout(() => request.abort(), 20000)
    dismiss()
    setResult({ owner, state: 'loading' })
    try { localStorage.setItem(key, '1') } catch { /* Optional invitation preference. */ }
    try {
      const { report } = await load(false, request.signal)
      if (useAuthStore.getState().token !== token || pending.current !== request) return
      setResult(report ? { owner, state: 'ready', report } : { owner, state: 'empty' })
    } catch {
      if (pending.current === request && useAuthStore.getState().token === token) setResult({ owner, state: 'error' })
    } finally {
      clearTimeout(timeout)
      if (pending.current === request) pending.current = undefined
    }
  }

  const current = result?.owner === owner ? result : null
  const close = () => {
    pending.current?.abort()
    pending.current = undefined
    setResult(null)
    dismiss()
  }
  const busy = current?.state === 'loading'
  return <YearContext.Provider value={owner ? { open, busy } : null}>
    {children}
    {owner && <NotificationToast variant="monthly-wrapped" type="info" title={copy.title} message={copy.ready}
      description={copy.invitation} isVisible={invite === owner || busy} onClose={busy ? close : dismiss} duration={busy ? 0 : 15000}
      icon={<Sparkles size={26} aria-hidden="true" />} accent="var(--pixel-accent)"
      action={<button type="button" className="wrapped-toast-action" disabled={busy} onClick={open}>{busy ? copy.loading : copy.open} →</button>} />}
    {current?.state === 'ready' && <YearViewer report={current.report} onClose={close} />}
    {(current?.state === 'empty' || current?.state === 'error') && <CommunityDialog open title={copy.title} onClose={close}>
      <p className="mb-4" role="status">{current.state === 'empty' ? copy.empty : common.error}</p>
      <button type="button" className="btn" onClick={current.state === 'empty' ? close : open}>{current.state === 'empty' ? common.done : common.retry}</button>
    </CommunityDialog>}
  </YearContext.Provider>
}
