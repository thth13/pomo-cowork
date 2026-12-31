'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight } from 'lucide-react'
import CommunityDialog from '@/components/CommunityDialog'
import { useI18n } from '@/components/I18nProvider'
import PixelSprout from '@/components/PixelSprout'
import { sliceCopy } from '@/lib/i18n/yearSlice'
import type { YearSlice } from '@/lib/wrapped/slice'
import { useAuthStore } from '@/store/useAuthStore'

const YearSliceViewer = dynamic(() => import('./YearSliceViewer'), { ssr: false })

export default function YearSliceButton() {
  const { token, user, isLoading } = useAuthStore()
  const owner = !isLoading && user && !user.isAnonymous && token ? user.id : null
  // A different account starts from a clean state and cancels anything in flight.
  return owner && token ? <Entry key={owner} token={token} /> : null
}

function Entry({ token }: { token: string }) {
  const { language } = useI18n()
  const copy = sliceCopy[language]
  const [state, setState] = useState<'idle' | 'loading' | 'error' | 'empty' | YearSlice>('idle')
  const pending = useRef<AbortController>()
  useEffect(() => () => { pending.current?.abort(); pending.current = undefined }, [])
  const close = () => setState('idle')
  const open = async () => {
    if (pending.current) return
    const request = new AbortController()
    pending.current = request
    const timeout = setTimeout(() => request.abort(), 20000)
    setState('loading')
    try {
      const query = new URLSearchParams({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' })
      const response = await fetch('/api/wrapped/2026/slice?' + query, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal: request.signal })
      if (!response.ok) throw new Error('2026 slice unavailable')
      const { slice } = await response.json() as { slice: YearSlice | null }
      if (pending.current === request) setState(slice ?? 'empty')
    } catch {
      if (pending.current === request) setState('error')
    } finally {
      clearTimeout(timeout)
      if (pending.current === request) pending.current = undefined
    }
  }
  return <>
    <button type="button" className="slice-invite" onClick={open} disabled={state === 'loading'} data-no-translate>
      <PixelSprout /><span><b>{copy.title}</b><small>{copy.teaser}</small></span>
      <em>{state === 'loading' ? copy.loading : copy.open}</em><ArrowRight size={18} aria-hidden="true" />
    </button>
    {typeof state === 'object' && createPortal(<YearSliceViewer slice={state} onClose={close} />, document.body)}
    {(state === 'empty' || state === 'error') && createPortal(<CommunityDialog open title={copy.title} onClose={close}>
      <p className="mb-4" role="status">{state === 'empty' ? copy.empty : copy.error}</p>
      <button type="button" className="btn" onClick={state === 'empty' ? close : open}>{state === 'empty' ? copy.close : copy.retry}</button>
    </CommunityDialog>, document.body)}
  </>
}
