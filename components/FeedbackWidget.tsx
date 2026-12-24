'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { MessageCircle, X } from 'lucide-react'
import { useI18n } from '@/components/I18nProvider'
import SupportConversation, { useSupportConversation } from '@/components/SupportConversation'
import { feedbackCopy } from '@/lib/i18n/feedback'
import { useAuthStore } from '@/store/useAuthStore'
import { useHomeTimerScene } from '@/hooks/useHomeTimerScene'

const SEEN_KEY = 'feedback_widget_seen'
const PROMPT_ANIM_MS = 300

export default function FeedbackWidget() {
  const { user, isAuthenticated, isLoading } = useAuthStore()
  const scene = useHomeTimerScene()
  const pathname = usePathname()

  // The support page shows the same conversation itself.
  if (pathname === '/purchase' || pathname === '/support' || scene || isLoading || !isAuthenticated || !user || user.isAnonymous) return null

  return <FeedbackWidgetContent key={user.id} />
}

function FeedbackWidgetContent() {
  const { language } = useI18n()
  const copy = feedbackCopy[language]
  const [open, setOpen] = useState(false)
  const [showPrompt, setShowPrompt] = useState(false)
  const [promptMounted, setPromptMounted] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const widgetRef = useRef<HTMLDivElement | null>(null)
  const conversation = useSupportConversation(open)
  const { unread } = conversation

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      if (localStorage.getItem(SEEN_KEY)) return
    } catch {
      // Feedback remains available when storage is blocked.
    }
    setPromptMounted(true)
    requestAnimationFrame(() => setShowPrompt(true))
    const timer = window.setTimeout(() => {
      setShowPrompt(false)
      try { localStorage.setItem(SEEN_KEY, '1') } catch { /* Optional prompt preference. */ }
    }, 20000)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!showPrompt && promptMounted) {
      const timer = window.setTimeout(() => {
        setPromptMounted(false)
      }, PROMPT_ANIM_MS)
      return () => window.clearTimeout(timer)
    }
    return undefined
  }, [showPrompt, promptMounted])

  const handleOpen = () => {
    setOpen(true)
    conversation.setError(null)
    if (typeof window !== 'undefined') {
      try { localStorage.setItem(SEEN_KEY, '1') } catch { /* Optional prompt preference. */ }
    }
    setShowPrompt(false)
  }

  const handleClose = useCallback(() => {
    if (widgetRef.current?.contains(document.activeElement)) {
      triggerRef.current?.focus({ preventScroll: true })
    }
    setOpen(false)
  }, [])

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null
      if (!target || !widgetRef.current) return
      if (!widgetRef.current.contains(target)) {
        handleClose()
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('touchstart', handlePointerDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('touchstart', handlePointerDown)
    }
  }, [open, handleClose])

  return (
    <div ref={widgetRef} className="feedback-widget fixed bottom-6 right-6 z-50 flex items-end justify-end"
      lang={language} data-no-translate
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.stopPropagation()
          handleClose()
        }
      }}>
      <div className="relative">
        {promptMounted && !open && (
          <div className={`feedback-prompt ${showPrompt ? 'feedback-prompt-visible' : ''}`}>
            {copy.prompt}
          </div>
        )}
        {open && (
          <section id="feedback-panel" role="dialog" aria-labelledby="feedback-title"
            aria-describedby="feedback-description" className="feedback-panel feedback-pop">
            <header className="feedback-header">
              <div className="feedback-heading">
                <MessageCircle size={16} aria-hidden="true" />
                <h2 id="feedback-title">{copy.title}</h2>
              </div>
              <button type="button" onClick={handleClose} className="feedback-close" aria-label={copy.close}>
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <SupportConversation conversation={conversation} descriptionId="feedback-description" focusOnMount />
          </section>
        )}
        <button ref={triggerRef} type="button" onClick={open ? handleClose : handleOpen}
          className="feedback-trigger" aria-label={open ? copy.close : unread ? `${copy.open} · ${copy.unread(unread)}` : copy.open}
          aria-expanded={open} aria-controls={open ? 'feedback-panel' : undefined}
          aria-haspopup="dialog" title={open ? copy.close : copy.open}>
          {open ? <X size={21} aria-hidden="true" /> : <MessageCircle size={21} aria-hidden="true" />}
          {!open && unread > 0 && <span className="menu-unread-badge" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
        </button>
      </div>
    </div>
  )
}
