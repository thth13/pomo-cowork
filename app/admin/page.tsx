'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import AdminShell, { sections } from '@/components/admin/AdminShell'
import AdminAllMetrics from '@/components/admin/AdminAllMetrics'
import AdminUserCounts from '@/components/admin/AdminUserCounts'
import AdminConversions from '@/components/admin/AdminConversions'
import AdminOverview from '@/components/admin/AdminOverview'
import AdminGroupSessions from '@/components/admin/AdminGroupSessions'
import AdminProductUpdates from '@/components/admin/AdminProductUpdates'
import AdminBeepMessages from '@/components/admin/AdminBeepMessages'
import AdminBeepEvents from '@/components/admin/AdminBeepEvents'
import AdminWorkspaceActivity from '@/components/admin/AdminWorkspaceActivity'
import AdminDataTable, { type AdminDataKind } from '@/components/admin/AdminDataTable'
import type { AdminSection } from '@/components/AdminReferralManager'

const AdminReferralManager = dynamic(() => import('@/components/AdminReferralManager'), {
  ssr: false,
  loading: () => <div className="admin-loading" role="status">Loading workspace…</div>,
})
const AdminPaywallEvents = dynamic(() => import('@/components/AdminPaywallEvents'), {
  ssr: false,
  loading: () => <div className="admin-loading" role="status">Loading activity…</div>,
})

export default function AdminPage() {
  const router = useRouter()
  const [section, setSection] = useState<AdminSection>('overview')
  const [eventsVisited, setEventsVisited] = useState(false)

  useEffect(() => {
    const syncSection = () => {
      let id = window.location.hash.slice(1)
      if (id === 'admin-content') return
      if (id === 'settings-changes') {
        const url = new URL(window.location.href)
        url.searchParams.set('activityTab', 'settings-changes')
        url.hash = 'activity'
        router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false })
        id = 'activity'
      }
      const next = sections.find(item => item.id === id)?.id ?? (new URLSearchParams(window.location.search).has('paywallPage') ? 'events' : 'overview')
      if (next === 'retention') {
        router.replace(`/admin/retention${window.location.search}`)
        return
      }
      setSection(next)
      if (next === 'events') setEventsVisited(true)
    }
    syncSection()
    window.addEventListener('hashchange', syncSection)
    return () => window.removeEventListener('hashchange', syncSection)
  }, [router])

  return (
    <AdminShell section={section}>
      {section === 'updates' && <AdminProductUpdates />}
      {section === 'overview' && <AdminOverview />}
      {section === 'activity' && <AdminWorkspaceActivity />}
      {section === 'group-sessions' && <AdminGroupSessions />}
      {section === 'metrics' && <AdminAllMetrics />}
      {section === 'conversions' && <AdminConversions />}
      {section === 'user-counts' && <AdminUserCounts />}
      {section === 'beep' && <AdminBeepMessages />}
      {section === 'beep-events' && <AdminBeepEvents />}
      <AdminReferralManager section={section} />
      {(['directory', 'chat', 'wall', 'habits', 'visitors'] as string[]).includes(section) && <AdminDataTable key={section} kind={section as AdminDataKind} />}
      {eventsVisited && <div hidden={section !== 'events'}><AdminPaywallEvents /></div>}
    </AdminShell>
  )
}
