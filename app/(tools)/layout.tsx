import ToolsHeader from '@/components/seo/ToolsHeader'
import Link from 'next/link'
import HomeLink from '@/components/HomeLink'
import './tools.css'

export default function ToolsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="seo-shell garden-page" lang="en" data-i18n-ignore>
      <a className="seo-skip" href="#seo-content">Skip to content</a>
      <ToolsHeader language="en">
        <nav aria-label="Main navigation">
          <Link href="/weekly-study-planner">Plan your study</Link>
          <Link href="/rooms">Rooms</Link>
          <Link href="/blog">Blog</Link>
          <HomeLink>Workspace <span aria-hidden="true">↗</span></HomeLink>
        </nav>
      </ToolsHeader>
      {children}
      <footer className="seo-footer">
        <HomeLink className="seo-brand">Pomo Cowork</HomeLink>
        <nav aria-label="Footer navigation"><Link href="/weekly-study-planner">Plan your study</Link><Link href="/pricing">Pricing</Link><Link href="/support">Support</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></nav>
      </footer>
    </div>
  )
}
