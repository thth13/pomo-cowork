import HomeLink from '@/components/HomeLink'
import ToolsHeader from '@/components/seo/ToolsHeader'
import Link from 'next/link'
import '../../(tools)/tools.css'

export default function SpanishToolsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="seo-shell garden-page" lang="es" data-i18n-ignore>
      <a className="seo-skip" href="#seo-content">Saltar al contenido</a>
      <ToolsHeader language="es">
        <nav aria-label="Navegación principal">
          <Link href="/rooms">Salas de estudio</Link>
          <HomeLink>Temporizador Pomodoro <span aria-hidden="true">↗</span></HomeLink>
        </nav>
      </ToolsHeader>
      {children}
      <footer className="seo-footer">
        <HomeLink className="seo-brand">Pomo Cowork</HomeLink>
        <nav aria-label="Navegación del pie de página">
          <Link href="/pricing">Planes</Link><Link href="/support">Ayuda</Link><Link href="/privacy">Privacidad</Link><Link href="/terms">Condiciones</Link>
        </nav>
      </footer>
    </div>
  )
}
