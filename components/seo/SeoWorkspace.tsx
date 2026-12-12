'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { AudioLines } from 'lucide-react'
import HomeLink from '@/components/HomeLink'
import PomodoroTimer from '@/components/PomodoroTimer'
import ActiveSessions from '@/components/ActiveSessions'
import ProjectList from '@/components/ProjectList'
import { useAuthStore } from '@/store/useAuthStore'
import { useConnectionStore } from '@/store/useConnectionStore'
import { useI18n } from '@/components/I18nProvider'
import { useWorkspaceAudio } from '@/components/WorkspaceAudio'
import { registerServiceWorker } from '@/lib/serviceWorker'
import FocusStage from './FocusStage'
import AestheticTimerStage from './AestheticTimerStage'
import StandaloneTimer from './StandaloneTimer'
import FlipClock from './FlipClock'
import FocusSounds from '@/components/FocusSounds'
import type { AmbientMixer } from '@/hooks/useAmbientSounds'
import type { SeoPage } from '@/lib/seoPages'

type Props = Pick<SeoPage, 'title' | 'defaults' | 'timerNote' | 'minimalGuide' | 'compactWorkspace' | 'workspaceTasks' | 'social' | 'socialHeading' | 'socialCopy' | 'appearance' | 'experience'> & {
  fullscreenTimerPage?: boolean
  aestheticHeading?: string
  socialAction?: ReactNode
}

export default function SeoWorkspace({ title, defaults, timerNote, minimalGuide = false, compactWorkspace = false, workspaceTasks = false, social, socialHeading, socialCopy, socialAction, appearance, experience, fullscreenTimerPage = false, aestheticHeading }: Props) {
  const [mounted, setMounted] = useState(false)
  const isLoading = useAuthStore((state) => state.isLoading)
  const isConnected = useConnectionStore((state) => state.isConnected)
  const { language } = useI18n()
  const totalOnlineCount = useConnectionStore(state => state.totalOnlineCount)
  const standalone = experience === 'exam' || experience === 'reading' || experience === 'classroom' || experience === 'clock'
  const quiet = Boolean(experience)
  const sounds = experience === 'aesthetic' || experience === 'lofi'
  const minimalTimer = experience === 'minimal' || experience === 'fullscreen' || experience === 'aesthetic' || experience === 'deep-work'
  const content = standalone ? (
    experience === 'clock' ? <FlipClock /> : <StandaloneTimer variant={experience === 'reading' || experience === 'classroom' ? experience : 'exam'} />
  ) : !mounted || isLoading ? (
    <div className="seo-loading" role="status">
      <span className="seo-spinner" aria-hidden="true" />
      <span>{language === 'es' ? 'Preparando el temporizador…' : 'Getting your timer ready…'}</span>
    </div>
  ) : <PomodoroTimer idleTitle={title} initialSettings={defaults}
    showTaskPicker={!minimalGuide} showRoomSwitch={!minimalGuide}
    keepMainTimerVisible={fullscreenTimerPage || Boolean(aestheticHeading)}
    timerFont={aestheticHeading ? 'cormorant' : fullscreenTimerPage ? 'space-grotesk' : undefined}
    presentation={aestheticHeading ? 'aesthetic' : fullscreenTimerPage ? 'fullscreen' : minimalTimer ? 'minimal' : undefined}
    focusPresets={experience === 'deep-work' || experience === 'coding'} showProject={experience === 'coding'}
    resetLabel={language === 'es' ? 'Reiniciar' : 'Reset'} />

  useEffect(() => {
    setMounted(true)
    registerServiceWorker()
  }, [])

  const socialPanel = !quiet && (
    <aside className="seo-social" aria-labelledby="social-heading">
      {!compactWorkspace && <p className="seo-eyebrow">{language === 'es' ? 'Un poco de compañía' : 'A little company'}</p>}
      <h2 id="social-heading">{socialHeading}</h2>
      {!compactWorkspace && <p>{socialCopy}</p>}
      <div className="seo-presence" lang={language}>
        {!mounted || isLoading ? (
          <p className="seo-presence-status" role="status">{language === 'es' ? 'Cargando sesiones en vivo…' : 'Loading live sessions…'}</p>
        ) : !isConnected ? (
          <p className="seo-presence-status" role="status">{language === 'es' ? 'Las sesiones en vivo no están disponibles. Reconectando…' : 'Live sessions are unavailable. Reconnecting…'}</p>
        ) : <ActiveSessions variant="page" />}
      </div>
      <div className="seo-social-links">
        <Link className="seo-text-link" href="/rooms">{language === 'es' ? 'Explorar salas de estudio' : 'Explore study rooms'} <span aria-hidden="true">↗</span></Link>
        {!compactWorkspace && <HomeLink className="seo-text-link">{language === 'es' ? 'Abrir el espacio compartido' : 'Open the shared workspace'} <span aria-hidden="true">↗</span></HomeLink>}
      </div>
    </aside>
  )

  return (
    <div className={`seo-workspace${social ? ' seo-workspace-social' : ''}${workspaceTasks ? ' seo-workspace-with-tasks' : ''}${appearance === 'aesthetic' && !aestheticHeading ? ' seo-workspace-aesthetic' : ''}${quiet ? ' seo-workspace-intent' : ''}${experience ? ` seo-experience-${experience}` : ''}`}>
      <section className="seo-timer" id="focus-timer" aria-labelledby="timer-heading" tabIndex={-1}>
        {!aestheticHeading && <h2 id="timer-heading" className={compactWorkspace || fullscreenTimerPage ? 'sr-only' : undefined}>{language === 'es' && (!experience || experience === 'minimal' || experience === 'aesthetic' || experience === 'deep-work') ? 'Tu próxima sesión de concentración' : experience === 'clock' ? 'Your online flip clock' : experience === 'exam' ? 'Your practice countdown' : experience === 'reading' ? 'Your reading session' : experience === 'classroom' ? 'Your classroom countdown' : 'Your next focus session'}</h2>}
        <div className="seo-timer-live" lang={language}>
          {aestheticHeading ? <AestheticTimerStage heading={aestheticHeading} sounds={<SeoSounds compact />}>
            {content}
          </AestheticTimerStage> : quiet ? <FocusStage presentation={fullscreenTimerPage ? 'fullscreen' : undefined}>
            {content}
            {experience === 'minimal' && !compactWorkspace && <p className="seo-online-count">
              {!mounted ? '—' : isConnected ? `${totalOnlineCount} ${language === 'es' ? 'en línea' : 'online'}` : (language === 'es' ? 'Reconectando…' : 'Reconnecting…')}
            </p>}
            {sounds && <SeoSounds />}
          </FocusStage> : content}
        </div>
        {!aestheticHeading && (timerNote || (!standalone && !compactWorkspace)) && <p className="seo-timer-note">{timerNote}{!standalone && !compactWorkspace && (language === 'es' ? ' Una sesión ya iniciada conserva sus tiempos.' : ' An existing session keeps its timing.')}</p>}
        {!aestheticHeading && !standalone && !compactWorkspace && <Link className="seo-text-link" href="/settings">{language === 'es' ? 'Ajustes de sonido y notificaciones' : 'Sound and notification settings'}</Link>}
        {experience === 'coding' && <p className="seo-timer-note">Sign in to select a project. Completed project sessions appear in your <Link className="seo-text-link" href="/projects">project journal</Link>.</p>}
        {workspaceTasks && <section className="seo-workspace-tasks" aria-labelledby="study-tasks-heading" lang={language}>
          <h2 id="study-tasks-heading">{language === 'es' ? 'Tus proyectos y tareas' : 'Your projects & tasks'}</h2>
          {!mounted || isLoading ? (
            <p role="status">{language === 'es' ? 'Cargando proyectos…' : 'Loading projects…'}</p>
          ) : <ProjectList />}
        </section>}
        <noscript><p>{language === 'es' ? 'Activa JavaScript para utilizar el temporizador interactivo.' : 'Enable JavaScript to run the interactive timer and see live sessions.'}</p></noscript>
      </section>
      {socialPanel && (socialAction ? (
        <div className="seo-social-column">
          {socialPanel}
          {socialAction}
        </div>
      ) : socialPanel)}
    </div>
  )
}

function SeoSounds({ compact = false }: { compact?: boolean }) {
  const mixer = useWorkspaceAudio()
  const { language } = useI18n()
  const label = language === 'es' ? 'Sonidos ambientales' : 'Ambient sounds'

  if (!compact) return <details className="seo-sounds" open>
    <summary>{label}</summary>
    <FocusSounds mixer={mixer} />
  </details>

  return <CompactSounds mixer={mixer} />
}

export function CompactSounds({ mixer }: { mixer: AmbientMixer }) {
  const { language } = useI18n()
  const label = language === 'es' ? 'Sonidos ambientales' : 'Ambient sounds'
  return <details className="seo-sounds aesthetic-sounds" onKeyDown={event => {
    if (event.key !== 'Escape' || !event.currentTarget.open || !(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return
    event.preventDefault()
    event.currentTarget.open = false
    event.currentTarget.querySelector('summary')?.focus()
  }}>
    <summary aria-label={label} title={label}><AudioLines size={17} strokeWidth={1.65} aria-hidden="true" /><span>{label}</span></summary>
    <div className="aesthetic-sounds-panel">
      <FocusSounds mixer={mixer} />
      <Link className="seo-text-link" href="/settings">{language === 'es' ? 'Ajustes de sonido y notificaciones' : 'Sound and notification settings'}</Link>
    </div>
  </details>
}
