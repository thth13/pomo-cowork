import { useId } from 'react'
import { BarChart3, CalendarCheck, Heart, Image as ImageIcon, Timer, Users } from 'lucide-react'
import { premiumAmbientIds } from '@/lib/premiumAmbientSounds'
import { useI18n } from './I18nProvider'

export default function PaywallFeatures() {
  const headingId = useId()
  const { t: { paywall: copy } } = useI18n()
  const features = [
    { icon: BarChart3, title: copy.insights, detail: copy.insightsDetail },
    { icon: CalendarCheck, title: copy.routines, detail: copy.routinesDetail },
    { icon: ImageIcon, title: copy.workspace, detail: copy.workspaceDetail.replace('{count}', String(premiumAmbientIds.length)) },
    { icon: Users, title: copy.createPrivateRooms, detail: copy.roomsDetail },
    { icon: Timer, title: copy.tracking, detail: copy.trackingDetail },
  ]

  return (
    <section className="paywall-features" aria-labelledby={headingId}>
      <h3 id={headingId}>{copy.includedInAllPlans}</h3>
      <ul>
        {features.map(({ title, detail, icon: Icon }) => (
          <li key={title}>
            <span className="paywall-feature-icon" aria-hidden="true"><Icon size={19} strokeWidth={1.8} /></span>
            <div><strong>{title}</strong><p>{detail}</p></div>
          </li>
        ))}
      </ul>
      <p className="paywall-support"><Heart size={15} aria-hidden="true" />{copy.supportProject}</p>
    </section>
  )
}
