'use client'

import { useEffect, useState } from 'react'
import { useAuthStore } from '@/store/useAuthStore'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import HomeLink from '@/components/HomeLink'
import { ArrowLeft, ArrowUpRight, Crown, LayoutDashboard, Link2, MessageSquare, MousePointer2, ShieldCheck, Users, MessageCircle, ListChecks, BarChart3 } from 'lucide-react'
import AdminAllMetrics from '@/components/admin/AdminAllMetrics'
import AdminUserCounts from '@/components/admin/AdminUserCounts'
import AdminConversions from '@/components/admin/AdminConversions'
import AdminOverview from '@/components/admin/AdminOverview'
import AdminProductUpdates from '@/components/admin/AdminProductUpdates'
import AdminBeepMessages from '@/components/admin/AdminBeepMessages'
import AdminBeepEvents from '@/components/admin/AdminBeepEvents'
import AdminWorkspaceActivity from '@/components/admin/AdminWorkspaceActivity'
import AdminDataTable, { type AdminDataKind } from '@/components/admin/AdminDataTable'
import type { AdminSection } from '@/components/AdminReferralManager'
import './admin.css'

const AdminReferralManager = dynamic(() => import('@/components/AdminReferralManager'), {
  ssr: false,
  loading: () => <div className="admin-loading" role="status">Loading workspace…</div>,
})
const AdminPaywallEvents = dynamic(() => import('@/components/AdminPaywallEvents'), {
  ssr: false,
  loading: () => <div className="admin-loading" role="status">Loading activity…</div>,
})

const primarySections = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, description: '' },
  { id: 'activity', label: 'Activity', icon: MousePointer2, description: '' },
  { id: 'user-counts', label: 'User counts', icon: Users, description: 'Registered and anonymous account counts by creation month. Calendar months use Kyiv time.' },
] as const

const secondarySections = [
  { id: 'metrics', label: 'All metrics', icon: BarChart3, description: 'Community totals, current activity, and all-time records.' },
  { id: 'conversions', label: 'Conversions', icon: BarChart3, description: 'Visitors, anonymous profiles, registrations and activity after 24 hours.' },
  { id: 'referrals', label: 'Referral links', icon: Link2, description: 'Manage campaign links and track the people they bring to Pomo.' },
  { id: 'users', label: 'Pro users', icon: Crown, description: 'Manage Premium access and review active memberships.' },
  { id: 'directory', label: 'All users', icon: Users, description: 'Registered and guest accounts with focus statistics, as in the user directory.' },
  { id: 'visitors', label: 'New visitors', icon: MousePointer2, description: 'First visits and landing pages, including visits before account creation. Times are shown in Kyiv time.' },
  { id: 'chat', label: 'Chat messages', icon: MessageSquare, description: 'Messages from the general chat and rooms you can access, newest first.' },
  { id: 'wall', label: 'Wall messages', icon: MessageCircle, description: 'Messages posted on every user profile.' },
  { id: 'habits', label: 'Habits', icon: ListChecks, description: 'Habit tracking across the community.' },
  { id: 'support', label: 'Support inbox', icon: MessageSquare, description: 'Messages and feedback from your community, in one place.' },
  { id: 'events', label: 'Paywall activity', icon: MousePointer2, description: 'Explore interactions with Premium and support. All event times are shown in Kyiv time.' },
] as const

const overviewLinks = [
  { id: 'beep-events', label: 'Beep activity', description: 'Onboarding and other interactions with Mr. Beep.' },
  { id: 'beep', label: 'Beep messages', description: 'Saved conversations with Mr. Beep across all accounts. All times are shown in Kyiv time.' },
  { id: 'updates', label: 'Product updates', description: 'Preview illustrated updates and send in-app notifications to registered accounts.' },
] as const

const sections = [...primarySections, ...secondarySections, ...overviewLinks]
const navGroups = [
  { className: 'admin-nav-primary', sections: primarySections },
  { className: 'admin-nav-secondary', sections: secondarySections },
]

export default function AdminPage() {
  const user = useAuthStore(state => state.user)
  const router = useRouter()
  const [section, setSection] = useState<AdminSection>('overview')
  const [eventsVisited, setEventsVisited] = useState(false)
  const active = sections.find(item => item.id === section) ?? sections[0]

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
      setSection(next)
      if (next === 'events') setEventsVisited(true)
    }
    syncSection()
    window.addEventListener('hashchange', syncSection)
    return () => window.removeEventListener('hashchange', syncSection)
  }, [router])

  useEffect(() => {
    const previous = document.title
    document.title = `${active.label} · Pomo Admin`
    return () => { document.title = previous }
  }, [active.label])

  useEffect(() => {
    if (overviewLinks.some(({ id }) => id === section)) window.scrollTo(0, 0)
  }, [section])

  return (
    <div className="admin-shell" data-no-translate>
      <a className="admin-skip" href="#admin-content">Skip to content</a>
      <aside className="admin-sidebar">
        <Link href="/admin" className="admin-brand"><span className="admin-brand-icon"><ShieldCheck size={23} aria-hidden="true" /></span><span>Pomo Cowork<small>Administration</small></span></Link>
        <p className="admin-nav-label">WORKSPACE</p>
        <nav aria-label="Admin sections" className="admin-nav">
          {navGroups.map(({ className, sections }) => <ul key={className} className={className}>
            {sections.map(({ id, label, icon: Icon }) => <li key={id}>
              <a href={`#${id}`} aria-current={section === id ? 'page' : undefined}><Icon size={18} aria-hidden="true" /><span>{label}</span>{section === id && <span className="admin-nav-dot" />}</a>
            </li>)}
          </ul>)}
        </nav>
        <div className="admin-sidebar-bottom"><HomeLink><ArrowLeft size={17} aria-hidden="true" />Back to workspace</HomeLink></div>
      </aside>
      <div className="admin-workspace">
        <header className="admin-topbar"><div className="admin-breadcrumb">Workspace <span>/</span> <strong>{active.label}</strong></div><div className="admin-account"><span className="admin-avatar" aria-hidden="true">{(user?.username || user?.email || 'A').slice(0, 1).toUpperCase()}</span><span>{user?.username || 'Admin'}<small>Administrator</small></span></div></header>
        <main className="admin-content" id="admin-content" tabIndex={-1}>
          <div className="admin-page-heading"><div><p className="admin-eyebrow">ADMIN CONSOLE</p><h1>{active.label}</h1>{active.description && <p>{active.description}</p>}</div><HomeLink className="admin-site-link">Open website<ArrowUpRight size={16} aria-hidden="true" /></HomeLink></div>
          {section === 'updates' && <AdminProductUpdates />}
          {section === 'overview' && <AdminOverview />}
          {section === 'activity' && <AdminWorkspaceActivity />}
          {section === 'metrics' && <AdminAllMetrics />}
          {section === 'conversions' && <AdminConversions />}
          {section === 'user-counts' && <AdminUserCounts />}
          {section === 'beep' && <AdminBeepMessages />}
          {section === 'beep-events' && <AdminBeepEvents />}
          <AdminReferralManager section={section} />
          {(['directory', 'chat', 'wall', 'habits', 'visitors'] as string[]).includes(section) && <AdminDataTable key={section} kind={section as AdminDataKind} />}
          {eventsVisited && <div hidden={section !== 'events'}><AdminPaywallEvents /></div>}
          {section === 'overview' && <nav className="admin-overview-links" aria-label="Additional admin sections">
            {overviewLinks.map(({ id, label }) => <a key={id} href={`#${id}`}>{label}</a>)}
          </nav>}
        </main>
      </div>
    </div>
  )
}
