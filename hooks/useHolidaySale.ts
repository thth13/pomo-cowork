'use client'

import { useEffect, useState } from 'react'
import { useTimerStore } from '@/store/useTimerStore'
import { holidayActive, holidayStart, holidayEnd } from '@/lib/proPricing'

export function useHolidaySale() {
  const [active, setActive] = useState(false)
  useEffect(() => {
    let timeout: number
    function sync() {
      window.clearTimeout(timeout)
      const now = Date.now()
      setActive(holidayActive(now))
      if (now < holidayEnd) {
        const next = now < holidayStart ? holidayStart : holidayEnd
        timeout = window.setTimeout(sync, Math.min(next - now, 2_147_483_647))
      }
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      window.clearTimeout(timeout)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])
  return active
}

const seenKey = 'pomo:holiday-2026:seen'
const day = 86_400_000
let lastShown = 0

export function markHolidaySeen() {
  lastShown = Date.now()
  try { localStorage.setItem(seenKey, String(lastShown)) } catch { /* Use in-memory fallback. */ }
}

function due() {
  try { lastShown = Number(localStorage.getItem(seenKey)) || lastShown } catch { /* Storage unavailable. */ }
  const now = Date.now()
  return now - lastShown >= 3 * day || (now >= holidayEnd - day && lastShown < holidayEnd - day)
}

export function useHolidayPopup(enabled: boolean) {
  const [open, setOpen] = useState(false)
  const running = useTimerStore(state => state.isRunning)
  useEffect(() => {
    if (!enabled || running || open || !due()) return
    const timeout = window.setInterval(() => {
      if (!due()) return window.clearInterval(timeout)
      if (document.hidden || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]:not([hidden]), .rank-toast, #group-session, [data-together-drawer][data-open], iframe[name^="paddle"]')) return
      window.clearInterval(timeout)
      markHolidaySeen()
      setOpen(true)
    }, 1200)
    return () => window.clearInterval(timeout)
  }, [enabled, running, open])
  return [open, setOpen] as const
}
