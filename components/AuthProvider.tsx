'use client'

import { useEffect } from 'react'
import CompanionPersistence from '@/components/CompanionPersistence'
import GuestVisitTracker from '@/components/GuestVisitTracker'
import { useAuthStore } from '@/store/useAuthStore'

export default function AuthProvider({ children }: { children: React.ReactNode }) {
  const checkAuth = useAuthStore(state => state.checkAuth)
  useEffect(() => {
    checkAuth()
  }, [checkAuth])

  return <><GuestVisitTracker /><CompanionPersistence />{children}</>
}
