'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { recordPageVisit } from '@/lib/workspaceActivityClient'
import { useAuthStore } from '@/store/useAuthStore'

export default function PageVisitTracker() {
  const pathname = usePathname()
  const lastPath = useRef<string | null>(null)
  useEffect(() => {
    const visit = () => recordPageVisit(pathname, useAuthStore.getState().token)
    if (lastPath.current !== pathname) {
      lastPath.current = pathname
      visit()
    }
    const onRestore = (event: PageTransitionEvent) => { if (event.persisted) visit() }
    window.addEventListener('pageshow', onRestore)
    return () => window.removeEventListener('pageshow', onRestore)
  }, [pathname])
  return null
}
