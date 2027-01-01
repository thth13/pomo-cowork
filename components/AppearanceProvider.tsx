'use client'

import { useEffect, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import WorkspaceBackground from '@/components/WorkspaceBackground'
import { usernameFromHandle } from '@/lib/journal/handles'
import { APPEARANCE_STORAGE_KEY, useAppearanceStore } from '@/store/useAppearanceStore'
import { useAuthStore } from '@/store/useAuthStore'

const sceneryRoutes = /^\/(?:beep|daily-flow|rooms|sessions|leaderboard|stats|statistics|habits|profile|user|ranks|settings|purchase|notifications|feed|discover|journal|projects)(?:\/|$)/

export function AppearanceProvider({ children, standalone = false }: { children: ReactNode; standalone?: boolean }) {
  const pathname = usePathname()
  useEffect(() => {
    useAppearanceStore.getState().hydrate()
    let expiryTimeout: number | undefined
    const syncAccess = () => {
      window.clearTimeout(expiryTimeout)
      useAppearanceStore.getState().syncProAccess()
      const { user: account, guestAccess } = useAuthStore.getState()
      const user = account ?? guestAccess
      const expiresIn = user?.proExpiresAt ? new Date(user.proExpiresAt).getTime() - Date.now() : 0
      if (user?.isPro && expiresIn > 0) {
        expiryTimeout = window.setTimeout(syncAccess, Math.min(expiresIn + 1, 2_147_483_647))
      }
    }
    syncAccess()
    const unsubscribe = useAuthStore.subscribe(syncAccess)
    if (standalone && useAuthStore.getState().isLoading) {
      void useAuthStore.getState().checkAuth()
    }
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea === localStorage && (event.key === APPEARANCE_STORAGE_KEY || event.key === null)) {
        useAppearanceStore.getState().restore(event.newValue)
      }
    }
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', syncAccess)
    return () => {
      unsubscribe()
      window.clearTimeout(expiryTimeout)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', syncAccess)
    }
  }, [standalone])
  return <>
    {(sceneryRoutes.test(pathname) || Boolean(usernameFromHandle(pathname.split('/')[1] || ''))) &&
      <div className="product-scenery" aria-hidden="true"><WorkspaceBackground product /></div>}
    {children}
  </>
}
