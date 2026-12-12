'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'
import { useI18n } from '@/components/I18nProvider'

interface FocusStageProps {
  children: ReactNode
  presentation?: 'aesthetic' | 'fullscreen' | 'study'
  backdrop?: ReactNode
  toolbarControls?: ReactNode
}

/** Shared fullscreen boundary: only the timer enters fullscreen, never the SEO guide. */
export default function FocusStage({ children, presentation, backdrop, toolbarControls }: FocusStageProps) {
  const stage = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [message, setMessage] = useState('')
  const { language } = useI18n()
  const es = language === 'es'

  useEffect(() => {
    const change = () => {
      const active = document.fullscreenElement === stage.current
      setExpanded(active)
      if (!active) trigger.current?.focus()
    }
    const leave = () => {
      if (document.fullscreenElement === stage.current) void document.exitFullscreen().catch(() => {})
      setExpanded(false)
    }
    document.addEventListener('pomo:leave-stage', leave)
    document.addEventListener('fullscreenchange', change)
    return () => {
      document.removeEventListener('pomo:leave-stage', leave)
      document.removeEventListener('fullscreenchange', change)
    }
  }, [])

  useEffect(() => {
    if (!expanded) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]') && !document.fullscreenElement) {
        setExpanded(false)
        trigger.current?.focus()
      }
    }
    // The CSS fallback also keeps keyboard focus inside its visible stage.
    const focusin = (event: FocusEvent) => {
      if (event.target instanceof Element && !stage.current?.contains(event.target) && !event.target.closest('dialog[open]')) {
        trigger.current?.focus()
      }
    }
    document.addEventListener('keydown', keydown)
    document.addEventListener('focusin', focusin)
    return () => {
      document.body.style.overflow = previous
      document.removeEventListener('keydown', keydown)
      document.removeEventListener('focusin', focusin)
    }
  }, [expanded])

  const toggle = async () => {
    setMessage('')
    if (expanded) {
      try {
        if (document.fullscreenElement === stage.current) await document.exitFullscreen()
        setExpanded(false)
      } catch {
        setMessage(es ? 'Pulsa Escape para salir de pantalla completa.' : 'Press Escape to exit fullscreen.')
      }
      trigger.current?.focus()
      return
    }
    try {
      if (!stage.current?.requestFullscreen) throw new Error('unsupported')
      await stage.current.requestFullscreen()
      setExpanded(true)
    } catch {
      setExpanded(true)
      setMessage(es ? 'Vista ampliada. El navegador no permite pantalla completa.' : 'Expanded view. Your browser does not allow fullscreen here.')
    }
  }

  const aesthetic = presentation === 'aesthetic'
  const toolbarBelow = aesthetic || presentation === 'study'
  const fullscreenLabel = expanded ? (es ? 'Salir de pantalla completa' : 'Exit fullscreen') : (es ? 'Pantalla completa' : 'Fullscreen')
  const FullscreenIcon = expanded ? Minimize2 : Maximize2
  const toolbar = <div className="seo-stage-toolbar">
    {toolbarControls}
    <button ref={trigger} type="button" className="seo-button" aria-pressed={expanded} onClick={toggle}
      aria-label={toolbarBelow ? fullscreenLabel : undefined} title={toolbarBelow ? fullscreenLabel : undefined}>
      {presentation ? <><FullscreenIcon size={17} strokeWidth={1.65} aria-hidden="true" /><span>{fullscreenLabel}</span></> : fullscreenLabel}
    </button>
  </div>

  return <div ref={stage} data-focus-stage role={expanded ? 'dialog' : undefined} aria-modal={expanded || undefined} aria-label={expanded ? (es ? 'Temporizador en pantalla completa' : 'Fullscreen timer') : undefined} className={`seo-focus-stage${aesthetic ? ' seo-focus-stage-aesthetic' : ''}${expanded ? ' is-expanded' : ''}`}>
    {backdrop}
    {!toolbarBelow && toolbar}
    <p className="seo-stage-message" role="status">{message}</p>
    {children}
    {toolbarBelow && toolbar}
  </div>
}
