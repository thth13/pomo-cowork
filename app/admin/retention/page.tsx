import type { Metadata } from 'next'
import AdminShell from '@/components/admin/AdminShell'
import AdminRetention from '@/components/admin/AdminRetention'
import './retention.css'

export const metadata: Metadata = {
  title: 'Retention · Pomo Admin',
  description: 'First focus, weekly engagement and returning users by cohort.',
  robots: { index: false, follow: false },
}

export default function RetentionPage() {
  return (
    <AdminShell section="retention">
      <AdminRetention />
    </AdminShell>
  )
}
