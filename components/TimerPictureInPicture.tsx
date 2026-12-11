'use client'

import { isTaskSelectionLocked } from '@/lib/taskSelection'

import { useEffect, useId, useRef, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { PictureInPicture2, X } from 'lucide-react'
import { useI18n } from '@/components/I18nProvider'
import { TimerActions, type TimerActionsProps } from '@/components/TimerControls'
import { useDocumentPictureInPicture } from '@/hooks/useDocumentPictureInPicture'
import { TaskPicker, TaskSessionStatus } from '@/components/TaskPicker'
import { useTaskMenu } from '@/hooks/useTaskMenu'
import { SessionType } from '@/types'
import { TaskOption } from '@/types/task'
import TimerStyleFace from './TimerStyleFace'
import { useAppearanceStore } from '@/store/useAppearanceStore'
import { BACKGROUNDS } from '@/lib/appearance'

interface TimerPictureInPictureProps {
  triggerTarget: HTMLElement | null
  focusTaskLabel?: string
  controller: ReturnType<typeof useDocumentPictureInPicture>
  actions: TimerActionsProps
  formattedTime: string
  sessionLabel: string
  sessionType: SessionType
  selectedTask: TaskOption | null
  taskOptions: TaskOption[]
  onSelectTask: (task: TaskOption | null) => void
  progress: number
  isTimeTracking: boolean
}

export function TimerPictureInPicture({
  triggerTarget,
  controller,
  focusTaskLabel,
  actions,
  formattedTime,
  sessionLabel,
  sessionType,
  selectedTask,
  taskOptions,
  onSelectTask,
  progress,
  isTimeTracking,
}: TimerPictureInPictureProps) {
  const { t, language } = useI18n()
  const timerStyle = useAppearanceStore(state => state.timerStyle)
  const timerFont = useAppearanceStore(state => state.timerFont)
  const backgroundId = useAppearanceStore(state => state.backgroundId)
  const scene = BACKGROUNDS.find(background => background.id === backgroundId)
  const { pipWindow, isSupported, isOpening, error, open, close, clearError } = controller
  const triggerRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  const messageId = useId()
  const status = actions.isPaused ? t.activeSessions.paused : actions.isRunning ? t.timer.running : t.timer.ready
  const label = pipWindow ? t.timer.closeMiniTimer : t.timer.openMiniTimer
  const taskLocked = isTaskSelectionLocked(actions.currentSession)
  const isTaskPickerDisabled = taskLocked || actions.isStarting || actions.isStopping
  const {
    isTaskMenuOpen,
    setIsTaskMenuOpen,
    taskSearch,
    setTaskSearch,
    taskPickerRef,
    taskDropdownRef,
  } = useTaskMenu(isTaskPickerDisabled || !pipWindow)

  useEffect(() => {
    if (pipWindow) pipWindow.document.title = `${formattedTime} · ${sessionLabel} | Pomo Cowork`
  }, [pipWindow, formattedTime, sessionLabel])

  useEffect(() => {
    if (!pipWindow) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault()
        close()
      }
    }
    pipWindow.addEventListener('keydown', onKeyDown)
    return () => pipWindow.removeEventListener('keydown', onKeyDown)
  }, [pipWindow, close])

  useEffect(() => {
    if (!pipWindow && wasOpen.current && document.hasFocus()) {
      triggerRef.current?.focus({ preventScroll: true })
    }
    wasOpen.current = !!pipWindow
  }, [pipWindow])

  if (isSupported !== true) return null

  const message = error === 'unsupported' ? t.timer.miniTimerUnsupported : error ? t.timer.miniTimerOpenFailed : ''

  return (
    <>
      {triggerTarget && createPortal(<>
        <button
          ref={triggerRef}
          type="button"
          className="pixel-timer-popout"
          onClick={pipWindow ? close : open}
          disabled={isOpening}
          aria-label={label}
          aria-pressed={!!pipWindow}
          aria-busy={isOpening}
          aria-describedby={message ? messageId : undefined}
          title={label}
        >
          <PictureInPicture2 size={18} aria-hidden="true" />
        </button>
        <div className="pixel-mini-timer-message" hidden={!message}>
          <p id={messageId} role="status">{message}</p>
          {message && (
            <button type="button" className="pixel-mini-timer-dismiss" aria-label={t.common.close} title={t.common.close} onClick={() => {
              clearError()
              triggerRef.current?.focus()
            }}>
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </>, triggerTarget)}
      {pipWindow && createPortal(
        <main className="mini-timer" data-timer-mode={sessionType} lang={language} data-no-translate="true">
          {scene && scene.kind !== 'default' && (
            <div className="workspace-background" aria-hidden="true">
              {/* Video scenes use their still preview in the compact window. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={scene.kind === 'video' ? scene.preview : scene.src} alt="" className="workspace-background-media" />
              <div className="workspace-background-wash" />
            </div>
          )}
          <header className="mini-timer-header">
            <span className="mini-timer-label"><span className="pixel-led timer-mode-marker" aria-hidden="true" />{sessionLabel}</span>
            {!taskLocked && <span className="mini-timer-status" role="status">
              {status}
            </span>}
          </header>
          <div className="mini-timer-display">
            <div className={`mini-timer-digits${formattedTime.length > 5 ? ' mini-timer-digits-long' : ''}`} data-timer-font={timerFont} data-timer-style={timerStyle} role="timer" aria-label={sessionLabel} aria-live="off">
              {timerStyle === 'progress-bar' ? <span className="timer-numerals" style={{ '--timer-character-count': formattedTime.length } as CSSProperties}>{formattedTime}</span> :
                <TimerStyleFace moving={!actions.isPaused} style={timerStyle} time={formattedTime} progress={isTimeTracking ? null : progress} label={sessionLabel} />}
            </div>
            {actions.currentSession && taskLocked ? (
              <TaskSessionStatus session={actions.currentSession} flowTaskTitle={focusTaskLabel} compact />
            ) : focusTaskLabel ? <p className="mini-timer-flow-task">{focusTaskLabel}</p> : <TaskPicker
              variant="mini-timer"
              sessionType={sessionType}
              isDisabled={isTaskPickerDisabled}
              isOpen={isTaskMenuOpen}
              onToggle={() => setIsTaskMenuOpen(value => !value)}
              onClose={() => setIsTaskMenuOpen(false)}
              taskPickerRef={taskPickerRef}
              taskDropdownRef={taskDropdownRef}
              selectedTask={selectedTask}
              onSelectTask={onSelectTask}
              filteredTaskOptions={taskOptions}
              taskSearch={taskSearch}
              onTaskSearchChange={setTaskSearch}
              hasTaskOptions={taskOptions.length > 0}
            />}
            {timerStyle === 'progress-bar' && !isTimeTracking && (
              <div className="pixel-timer-track mini-timer-track" role="progressbar" aria-label={sessionLabel} aria-valuenow={Math.round(Math.max(0, Math.min(100, progress)))} aria-valuemin={0} aria-valuemax={100}>
                {Array.from({ length: 24 }, (_, i) => <span key={i} className={progress >= (i + 1) / 24 * 100 ? 'filled' : ''} />)}
              </div>
            )}
          </div>
          <TimerActions {...actions} compact />
        </main>,
        pipWindow.document.body
      )}
    </>
  )
}
