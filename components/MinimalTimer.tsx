'use client'

import { createPortal } from 'react-dom'
import { Settings } from 'lucide-react'
import { useHomeTimerScene } from '@/hooks/useHomeTimerScene'
import AppearanceSettings from './AppearanceSettings'
import WorkspaceWindow from './WorkspaceWindow'
import { TimerControls, type TimerActionsProps } from './TimerControls'
import { useI18n } from './I18nProvider'
import { gardenCopy } from '@/lib/i18n/garden'
import { SessionType } from '@/types'
import TimerStyleFace from './TimerStyleFace'
import { useAppearanceStore } from '@/store/useAppearanceStore'
import styles from './MinimalTimer.module.css'

export const MINIMAL_TIMER_ID = 'workspace-minimal-timer'
const activate = () => {}

interface MinimalTimerProps {
  open: boolean
  onClose: () => void
  onOpenSettings: () => void
  actions: TimerActionsProps
  progress: number | null
  formattedTime: string
  sessionLabel: string
  sessionType: SessionType
  onSessionTypeChange: (type: SessionType) => void
}

export default function MinimalTimer({ open, onClose, onOpenSettings, actions, progress, formattedTime, sessionLabel, sessionType, onSessionTypeChange }: MinimalTimerProps) {
  const { t, language } = useI18n()
  const scene = useHomeTimerScene()
  const timerStyle = useAppearanceStore(state => state.timerStyle)
  const timerFont = useAppearanceStore(state => state.timerFont)
  const status = actions.isPaused ? t.activeSessions.paused : actions.isRunning ? t.timer.running : t.timer.ready
  if (typeof document === 'undefined') return null
  const close = () => {
    const restoreFocus = document.getElementById(MINIMAL_TIMER_ID)?.contains(document.activeElement)
    onClose()
    if (restoreFocus) requestAnimationFrame(() => {
      const dock = document.querySelector<HTMLElement>('.workspace-dock')
      const dockTrigger = dock?.getClientRects().length
        ? dock.querySelector<HTMLButtonElement>(`button[aria-controls="${MINIMAL_TIMER_ID}"]`) ?? dock.querySelector<HTMLButtonElement>('.workspace-dock-heading button')
        : null
      const target = dockTrigger ?? document.querySelector<HTMLButtonElement>('[data-workspace-menu-trigger]')
      target?.focus({ preventScroll: true })
    })
  }

  return createPortal(
    <WorkspaceWindow id={MINIMAL_TIMER_ID} tool="timer" title={gardenCopy[language].minimalTimer}
      variant="timer" open={open} layer={9} onActivate={activate} onClose={close}
      headerAction={<>
        {!scene && <AppearanceSettings triggerClassName={styles.headerButton} />}
        <button type="button" className={styles.headerButton} onClick={onOpenSettings}
          aria-haspopup="dialog" aria-label={t.settingsModal.title} title={t.settingsModal.title}>
          <Settings size={16} aria-hidden="true" />
        </button>
      </>}>
      <div className={styles.content} data-no-translate="true">
        <TimerControls {...actions} compact presentation="inline" sessionType={sessionType} onSessionTypeChange={onSessionTypeChange}>
          <div className={styles.display}>
            <div className={styles.caption}>
              <span className={styles.label}>{sessionLabel}</span>
              <span className={styles.status} role="status" data-running={actions.isRunning && !actions.isPaused}>{status}</span>
            </div>
            <div className={styles.time} data-timer-font={timerFont} data-timer-style={timerStyle} data-long={formattedTime.length > 5}
              role="timer" aria-label={sessionLabel} aria-live="off">
              {timerStyle === 'progress-bar' ? formattedTime :
                <TimerStyleFace moving={!actions.isPaused} style={timerStyle} time={formattedTime} progress={progress} label={sessionLabel} />}
            </div>
          </div>
        </TimerControls>
      </div>
    </WorkspaceWindow>, document.body
  )
}
