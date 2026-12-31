'use client'

import dynamic from 'next/dynamic'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import CommunityDialog from '@/components/CommunityDialog'
import { useI18n } from '@/components/I18nProvider'
import PixelSprout from '@/components/PixelSprout'
import { calendarDate } from '@/lib/calendar'
import { sliceCopy } from '@/lib/i18n/yearSlice'
import type { YearSlice } from '@/lib/wrapped/slice'
import { useAuthStore } from '@/store/useAuthStore'

const YearSliceViewer = dynamic(() => import('./YearSliceViewer'), { ssr: false })
const YearSliceInvite = dynamic(() => import('./YearSliceInvite'), { ssr: false })
const SliceContext = createContext<{ open: () => void; busy: boolean } | null>(null)

export default function YearSliceButton() {
  const { language } = useI18n()
  const copy = sliceCopy[language]
  const year = useContext(SliceContext)
  if (!year) return null
  return <button type="button" className="slice-invite" onClick={year.open} disabled={year.busy} data-no-translate>
    <PixelSprout /><span><b>{copy.title}</b><small>{copy.teaser}</small></span>
    <em>{year.busy ? copy.loading : copy.open}</em><ArrowRight size={18} aria-hidden="true" />
  </button>
}

// Sits beside the account menu on every page. Guests have no slice context, so they never see it.
export function YearRecapNavButton({ onOpen }: { onOpen: () => void }) {
  const { language } = useI18n()
  const label = sliceCopy[language].recap
  const year = useContext(SliceContext)
  if (!year) return null
  return <button type="button" className="workspace-upgrade workspace-recap" aria-haspopup="dialog" aria-label={label} title={label}
    aria-busy={year.busy} onClick={() => { onOpen(); year.open() }} data-no-translate>
    <PixelSprout /><span>{label}</span>
  </button>
}

type Result = { owner: string; state: 'loading' | 'error' | 'empty' | YearSlice }

export function YearSliceProvider({ children }: { children: ReactNode }) {
  const { token, user, isLoading } = useAuthStore()
  const { language } = useI18n()
  const copy = sliceCopy[language]
  const owner = !isLoading && user && !user.isAnonymous && token ? user.id : null
  const key = 'pomo:sliced:2026:invited:' + owner
  const [invite, setInvite] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const pending = useRef<AbortController>()
  // Only a decision ends the invitation, so a reload does not lose it.
  const settle = useCallback(() => {
    setInvite(null)
    try { localStorage.setItem(key, '1') } catch { /* Optional invitation preference. */ }
  }, [key])
  const load = useCallback(async (check: boolean, signal: AbortSignal) => {
    const query = new URLSearchParams({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' })
    if (check) query.set('check', '1')
    const response = await fetch('/api/wrapped/2026/slice?' + query, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal })
    if (!response.ok) throw new Error('2026 slice unavailable')
    return await response.json() as { available?: boolean; slice?: YearSlice | null }
  }, [token])

  useEffect(() => {
    setResult(null)
    setInvite(null)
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
        if (document.hidden || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]:not([hidden]), .rank-toast, iframe[name^="paddle"]')) {
          timer = setTimeout(check, 5000)
          return
        }
        setInvite(owner)
      } catch { /* The buttons remain available without browser storage or an invitation. */ }
    }
    timer = setTimeout(check, 3500)
    return () => {
      clearTimeout(timer)
      controller.abort()
      pending.current?.abort()
      pending.current = undefined
    }
  }, [owner, key, load])

  const open = async () => {
    if (!owner || pending.current) return
    const request = new AbortController()
    pending.current = request
    const timeout = setTimeout(() => request.abort(), 20000)
    setResult({ owner, state: 'loading' })
    try {
      const { slice } = await load(false, request.signal)
      if (pending.current !== request) return
      setResult({ owner, state: slice ?? 'empty' })
      settle()
    } catch {
      if (pending.current === request) setResult({ owner, state: 'error' })
    } finally {
      clearTimeout(timeout)
      if (pending.current === request) pending.current = undefined
    }
  }
  const close = () => {
    pending.current?.abort()
    pending.current = undefined
    setResult(null)
    settle()
  }

  // A different account never sees the previous one's year.
  const state = result?.owner === owner ? result?.state : undefined
  const busy = state === 'loading'
  return <SliceContext.Provider value={owner ? { open, busy } : null}>
    {children}
    {invite && invite === owner && (state === undefined || busy) && <YearSliceInvite busy={busy} onOpen={open} onClose={close} />}
    {typeof state === 'object' && <YearSliceViewer slice={state} onClose={close} />}
    {(state === 'empty' || state === 'error') && <CommunityDialog open title={copy.title} onClose={close}>
      <p className="mb-4" role="status">{state === 'empty' ? copy.empty : copy.error}</p>
      <button type="button" className="btn" onClick={state === 'empty' ? close : open}>{state === 'empty' ? copy.close : copy.retry}</button>
    </CommunityDialog>}
  </SliceContext.Provider>
}
