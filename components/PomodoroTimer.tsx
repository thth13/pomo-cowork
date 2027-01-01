'use client'

import { isTaskSelectionLocked } from '@/lib/taskSelection'

import { dailyFlowCopy } from '@/lib/i18n/dailyFlow'
import { useDailyFlowStore } from '@/store/useDailyFlowStore'
import { usePetStore } from '@/store/usePetStore'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ComponentType, type CSSProperties } from 'react'
import { Settings } from 'lucide-react'
import { createPortal } from 'react-dom'
import { usePathname } from 'next/navigation'
import { StudyClock } from './seo/LocalStudyTimer'
import { freshStudyDesk, studySettings, useTimerScene } from '@/store/useTimerScene'
import type { StudyScene } from '@/lib/timerScenes'
import { TimerSlot } from '@/components/TimerMountContext'
import FloatingTimer from '@/components/FloatingTimer'
import MinimalTimer from '@/components/MinimalTimer'
import { useFocusPreferencesStore } from '@/store/useFocusPreferencesStore'
import { TIME_TRACKER_DURATION_MINUTES, useTimerStore } from '@/store/useTimerStore'
import { useTimerActionsStore } from '@/store/useTimerActionsStore'
import { TimerAnnouncementPresence } from '@/components/AnnouncementProvider'
import { hasActiveProAccess } from '@/lib/proAccess'
import { premiumProfile, useAuthStore } from '@/store/useAuthStore'
import { useRoomStore } from '@/store/useRoomStore'
import { useSocket } from '@/hooks/useSocket'
import { useWakeLock } from '@/hooks/useWakeLock'
import { useSessionRestore } from '@/hooks/useSessionRestore'
import { useTimerSync } from '@/hooks/useTimerSync'
import { saveTimerDurations, isValidTimerDurations, TIMER_SETTINGS_STORAGE_KEY } from '@/services/timerSettingsService'
import { usePageVisibility } from '@/hooks/usePageVisibility'
import { useAutoStart } from '@/hooks/useAutoStart'
import { SessionStatus, SessionType } from '@/types'
import { getOrCreateAnonymousId, getAnonymousUsername } from '@/lib/anonymousUser'
import { sendMessageToServiceWorker } from '@/lib/serviceWorker'
import { sessionService, SessionData } from '@/services/sessionService'
import { taskService } from '@/services/taskService'
import { prepareNotificationSound } from '@/lib/notificationSound'
import { useNotifications } from '@/hooks/useNotifications'
import { TaskOption } from '@/types/task'
import ProjectPicker from '@/components/journal/ProjectPicker'
import { TaskPicker, TaskSessionStatus } from '@/components/TaskPicker'
import { TimerControls, type TimerActionsProps } from '@/components/TimerControls'
import { TimerPictureInPicture } from '@/components/TimerPictureInPicture'
import { useDocumentPictureInPicture } from '@/hooks/useDocumentPictureInPicture'
import { SettingsModal } from '@/components/SettingsModal'
import AppearanceSettings from '@/components/AppearanceSettings'
import TimerStyleFace from './TimerStyleFace'
import TimerStats from './TimerStats'
import { timerStatsPosition, timerStatsPatch, type TimerStatsPosition } from '@/lib/focusPreferences'
import { useAppearanceStore } from '@/store/useAppearanceStore'
import type { TimerFont } from '@/lib/appearance'
import AuthModal from '@/components/AuthModal'
import GuestSignupModal from '@/components/GuestSignupModal'
import { recordGuestFocusCompletion } from '@/lib/guestSignupPrompt'
import { PaywallModal } from '@/components/PaywallModal'
import { useTaskMenu } from '@/hooks/useTaskMenu'
import { useThrottle } from '@/hooks/useThrottle'
import { useI18n } from '@/components/I18nProvider'

export interface TimerFaceProps {
  actions: TimerActionsProps
  seconds: number
  type: SessionType
  changeType: (type: SessionType) => void
  openSettings: () => void
}

export interface PomodoroTimerProps {
  /** Replaces the standard panel while keeping this timer's sessions and sync. */
  face?: ComponentType<TimerFaceProps>
  studyScene?: StudyScene
  sceneBackdrop?: React.ReactNode
  sharedFocus?: React.ReactNode
  dailyFlow?: boolean
  idleTitle?: string
  onSessionComplete?: () => void
  initialSettings?: TimerSettingsForm
  resetLabel?: string
  presentation?: 'minimal' | 'aesthetic' | 'fullscreen'
  timerFont?: TimerFont
  keepMainTimerVisible?: boolean
  focusPresets?: boolean
  showRoomSwitch?: boolean
  showProject?: boolean
  showTaskPicker?: boolean
}

interface TimerSettingsForm {
  workDuration: number
  shortBreak: number
  longBreak: number
  longBreakAfter: number
}

interface TimerState {
  sessionType: SessionType
  notificationEnabled: boolean
  soundEnabled: boolean
  soundVolume: number
  isTimeTrackerMode: boolean
  isStarting: boolean
  isStopping: boolean
  isSettingsOpen: boolean
  settingsForm: TimerSettingsForm
  isAutoStartEnabled: boolean
}

type TimerAction =
  | { type: 'SET_SESSION_TYPE'; payload: SessionType }
  | { type: 'SET_NOTIFICATION_ENABLED'; payload: boolean }
  | { type: 'SET_SOUND_ENABLED'; payload: boolean }
  | { type: 'SET_SOUND_VOLUME'; payload: number }
  | { type: 'SET_STARTING'; payload: boolean }
  | { type: 'SET_STOPPING'; payload: boolean }
  | { type: 'SET_SETTINGS_OPEN'; payload: boolean }
  | { type: 'SET_SETTINGS_FORM'; payload: TimerSettingsForm }
  | { type: 'UPDATE_SETTINGS_FORM'; payload: { field: keyof TimerSettingsForm; value: number } }
  | { type: 'SET_AUTO_START_ENABLED'; payload: boolean }
  | { type: 'SET_TIME_TRACKER_MODE'; payload: boolean }
  | { type: 'SET_PREFERENCES'; payload: { notificationEnabled: boolean; soundEnabled: boolean; soundVolume: number } }

const readBooleanFromLocalStorage = (key: string, fallback: boolean): boolean => {
  if (typeof window === 'undefined') {
    return fallback
  }
  const stored = localStorage.getItem(key)
  if (stored === null) {
    return fallback
  }
  return stored === 'true'
}

const readPreferencesFromLocalStorage = () => {
  if (typeof window === 'undefined') {
    return null
  }

  try {
    const stored = localStorage.getItem('pomodoro:preferences')
    if (!stored) {
      return null
    }

    return JSON.parse(stored) as {
      notificationEnabled: boolean
      soundEnabled: boolean
      soundVolume: number
    }
  } catch (error) {
    console.warn('Failed to parse stored pomodoro preferences', error)
    return null
  }
}

const createInitialTimerState = (durations: TimerSettingsForm): TimerState => {
  const storedPreferences = readPreferencesFromLocalStorage()

  return {
    sessionType: SessionType.WORK,
    notificationEnabled: storedPreferences?.notificationEnabled ?? true,
    soundEnabled: storedPreferences?.soundEnabled ?? true,
    soundVolume: storedPreferences?.soundVolume ?? 0.5,
    isTimeTrackerMode: readBooleanFromLocalStorage('pomodoro:timeTrackerMode', false),
    isStarting: false,
    isStopping: false,
    isSettingsOpen: false,
    settingsForm: { ...durations },
    isAutoStartEnabled: readBooleanFromLocalStorage('pomodoro:autoStartEnabled', true),
  }
}

function timerReducer(state: TimerState, action: TimerAction): TimerState {
  switch (action.type) {
    case 'SET_SESSION_TYPE':
      return { ...state, sessionType: action.payload }
    case 'SET_NOTIFICATION_ENABLED':
      return { ...state, notificationEnabled: action.payload }
    case 'SET_SOUND_ENABLED':
      return { ...state, soundEnabled: action.payload }
    case 'SET_SOUND_VOLUME':
      return { ...state, soundVolume: action.payload }
    case 'SET_STARTING':
      return { ...state, isStarting: action.payload }
    case 'SET_STOPPING':
      return { ...state, isStopping: action.payload }
    case 'SET_SETTINGS_OPEN':
      return { ...state, isSettingsOpen: action.payload }
    case 'SET_SETTINGS_FORM':
      return { ...state, settingsForm: action.payload }
    case 'UPDATE_SETTINGS_FORM':
      return {
        ...state,
        settingsForm: {
          ...state.settingsForm,
          [action.payload.field]: action.payload.value,
        },
      }
    case 'SET_AUTO_START_ENABLED':
      return { ...state, isAutoStartEnabled: action.payload }
    case 'SET_TIME_TRACKER_MODE':
      return {
        ...state,
        isTimeTrackerMode: action.payload,
        sessionType: !action.payload && state.sessionType === SessionType.TIME_TRACKING
          ? SessionType.WORK
          : state.sessionType,
      }
    case 'SET_PREFERENCES':
      return {
        ...state,
        notificationEnabled: action.payload.notificationEnabled,
        soundEnabled: action.payload.soundEnabled,
        soundVolume: action.payload.soundVolume,
      }
    default:
      return state
  }
}


export function PomodoroTimerRuntime({ target, returnHref, face: Face, studyScene, sceneBackdrop, sharedFocus, onSessionComplete, idleTitle = 'Pomo Cowork', initialSettings, resetLabel, presentation, timerFont: timerFontOverride, keepMainTimerVisible = false, focusPresets = false, showProject = false, showTaskPicker = true, showRoomSwitch = true, dailyFlow = false }: PomodoroTimerProps & { target?: HTMLElement; returnHref: string }) {
  const flowTaskTitle = useDailyFlowStore(state => {
    const taskId = state.data.queue[0]
    return dailyFlow ? state.data.tasks.find(task => task.id === taskId)?.title : undefined
  })
  const flowRestoreSessionId = useDailyFlowStore(state => state.restorePending ? state.data.cursor?.sessionId : undefined)
  const flowRestorePending = useDailyFlowStore(state => state.restorePending)
  const flowError = useDailyFlowStore(state => state.error)
  const flowBlocked = dailyFlow && (flowRestorePending || flowError === 'conflict' || flowError === 'invalid')
  const timerStyle = useAppearanceStore(state => state.timerStyle)
  const timerFont = useAppearanceStore(state => timerFontOverride ?? state.timerFont)
  const { t, language } = useI18n()
  const pictureInPicture = useDocumentPictureInPicture()
  const minimalTimerEnabled = useFocusPreferencesStore(state => state.minimalTimer)
  const hideMainTimer = minimalTimerEnabled && !keepMainTimerVisible
  const modesFirst = presentation === 'aesthetic' || presentation === 'fullscreen'
  const pathname = usePathname()
  const isHomePage = pathname === '/' || pathname === '/es'
  const hideRoomSwitch = useFocusPreferencesStore(state => state.hideRoomSwitch)
  const minimalTimerVisible = useFocusPreferencesStore(state => state.minimalTimerVisible)
  const setMinimalTimerVisible = useFocusPreferencesStore(state => state.setMinimalTimerVisible)
  const [pictureInPictureAnchor, setPictureInPictureAnchor] = useState<HTMLDivElement | null>(null)
  const {
    isRunning,
    timeRemaining,
    currentSession,
    completedSessions,
    workDuration,
    shortBreak,
    longBreak,
    longBreakAfter,
    selectedTask,
    setSelectedTask,
    startSession,
    pauseSession,
    resumeSession,
    completeSession,
    cancelSession,
    restoreSession,
    previewSessionType,
    initializeWithSettings,
    taskOptions,
  } = useTimerStore()

  const { user, isAuthenticated } = useAuthStore()
  const isProMember = useAuthStore(state => hasActiveProAccess(premiumProfile(state)))
  const {
    currentRoomId,
    currentRoomName,
    lastRoomId,
    lastRoomName,
    lastRoomBackgroundGradientKey,
    setCurrentRoom,
    resetToGlobal,
  } = useRoomStore()
  const { emitSessionStart, emitSessionSync, emitSessionPause, emitSessionEnd, emitTimerTick } = useSocket()

  const [timerState, dispatchTimer] = useReducer(
    timerReducer,
    { workDuration, shortBreak, longBreak, longBreakAfter },
    (durations) => {
      const state = createInitialTimerState(durations)
      return (initialSettings || studyScene) && !currentSession ? { ...state, isTimeTrackerMode: false } : state
    }
  )
  const appliedInitialSettings = useRef('')
  const themed = Boolean(studyScene || presentation === 'aesthetic')
  const [guestMinutes, setGuestMinutes] = useState<number>()
  // Keep attribution tied to the originating session, even after a scene change.
  const origin = useRef<{ id: string; subject?: number; themed: boolean } | null>(null)
  useEffect(() => useAuthStore.subscribe((next, prev) => {
    if (prev.user?.id && next.user?.id !== prev.user.id && next.convertedAnonymousId !== prev.user.id) {
      origin.current = null
      useTimerScene.setState(freshStudyDesk())
    }
  }), [])
  useEffect(() => useTimerStore.subscribe((state, prev) => {
    const session = state.currentSession
    if (session && session.id !== prev.currentSession?.id) {
      if (session.id.startsWith('temp_')) {
        origin.current = { id: session.id, themed, subject: studyScene === 'pastel' ? useTimerScene.getState().active : undefined }
      } else if (origin.current && origin.current.id === prev.currentSession?.id && prev.currentSession.id.startsWith('temp_')) {
        origin.current.id = session.id
      }
    }
    const previous = prev.currentSession
    const entry = origin.current
    if (!previous || entry?.id !== previous.id || state.completionSequence === prev.completionSequence) return
    if (previous.type === SessionType.WORK && entry.subject !== undefined) {
      useTimerScene.setState(data => ({ subjects: data.subjects.map((subject, index) => index === entry.subject
        ? { ...subject, sessions: subject.sessions + 1, minutes: subject.minutes + previous.duration }
        : subject) }))
    }
  }), [studyScene, themed])
  const {
    sessionType,
    notificationEnabled,
    soundEnabled,
    soundVolume,
    isStarting,
    isStopping,
    isSettingsOpen,
    settingsForm,
    isAutoStartEnabled,
    isTimeTrackerMode,
  } = timerState
  const completedSessionIdRef = useRef<string | null>(null)
  const startRequestIdRef = useRef(0)
  const lastStoppedSessionIdRef = useRef<string | null>(null)
  const canTriggerAction = useThrottle(1000)
  const [settingsSaveError, setSettingsSaveError] = useState('')
  const [isPausing, setIsPausing] = useState(false)
  const [isResuming, setIsResuming] = useState(false)
  const [isPaywallOpen, setIsPaywallOpen] = useState(false)
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false)
  const [isGuestSignupOpen, setIsGuestSignupOpen] = useState(false)
  const statsPosition = useFocusPreferencesStore(timerStatsPosition)
  const [statsDraft, setStatsDraft] = useState<TimerStatsPosition | null>(null)
  const showStats = isHomePage && !sharedFocus && !themed && !dailyFlow && !hideMainTimer && !!target
  const statsTarget = showStats && statsPosition === 'corner' ? target?.closest('.workspace-page') : null
  const timerStats = showStats && statsPosition !== 'hidden' && <TimerStats key={user?.id ?? 'guest'}
    inline={statsPosition === 'timer'} paused={isSettingsOpen || isGuestSignupOpen || isAuthModalOpen || isPaywallOpen} />

  const openPaywallOrRegister = () => {
    if (!isAuthenticated || user?.isAnonymous) {
      setIsAuthModalOpen(true)
      return
    }

    setIsPaywallOpen(true)
  }

  const setSessionType = useCallback(
    (type: SessionType) => dispatchTimer({ type: 'SET_SESSION_TYPE', payload: type }),
    [dispatchTimer]
  )
  const setNotificationEnabled = useCallback(
    (value: boolean) => dispatchTimer({ type: 'SET_NOTIFICATION_ENABLED', payload: value }),
    [dispatchTimer]
  )
  const setSoundEnabled = useCallback(
    (value: boolean) => dispatchTimer({ type: 'SET_SOUND_ENABLED', payload: value }),
    [dispatchTimer]
  )
  const setSoundVolume = useCallback(
    (value: number) => dispatchTimer({ type: 'SET_SOUND_VOLUME', payload: value }),
    [dispatchTimer]
  )
  const setIsTimeTrackerMode = useCallback(
    (value: boolean) => dispatchTimer({ type: 'SET_TIME_TRACKER_MODE', payload: value }),
    [dispatchTimer]
  )
  const setIsStarting = useCallback(
    (value: boolean) => dispatchTimer({ type: 'SET_STARTING', payload: value }),
    [dispatchTimer]
  )
  const setIsStopping = useCallback(
    (value: boolean) => dispatchTimer({ type: 'SET_STOPPING', payload: value }),
    [dispatchTimer]
  )
  const setIsSettingsOpen = useCallback(
    (value: boolean) => dispatchTimer({ type: 'SET_SETTINGS_OPEN', payload: value }),
    [dispatchTimer]
  )
  const setSettingsForm = useCallback(
    (form: TimerSettingsForm) => dispatchTimer({ type: 'SET_SETTINGS_FORM', payload: form }),
    [dispatchTimer]
  )
  const updateSettingsForm = useCallback(
    (field: keyof TimerSettingsForm, value: number) =>
      dispatchTimer({ type: 'UPDATE_SETTINGS_FORM', payload: { field, value } }),
    [dispatchTimer]
  )
  const setIsAutoStartEnabled = useCallback(
    (value: boolean | ((prev: boolean) => boolean)) => {
      const nextValue = typeof value === 'function' ? value(isAutoStartEnabled) : value
      dispatchTimer({ type: 'SET_AUTO_START_ENABLED', payload: nextValue })
    },
    [dispatchTimer, isAutoStartEnabled]
  )

  const isTaskPickerDisabled = isTaskSelectionLocked(currentSession)
  const isRoomSwitchDisabled = Boolean(isRunning && currentSession)
  const isTimerRunning = Boolean(currentSession && isRunning)

  const {
    isTaskMenuOpen,
    setIsTaskMenuOpen,
    taskSearch,
    setTaskSearch,
    taskPickerRef,
    taskDropdownRef,
  } = useTaskMenu(isTaskPickerDisabled)

  const { scheduleAutoStart, clearAutoStart } = useAutoStart(isAutoStartEnabled)

  useWakeLock(Boolean(isRunning && currentSession))

  const { mutateSessions, restoreError } = useSessionRestore({
    relatedSessionId: flowRestoreSessionId,
    onSnapshot: (session, lastSession, relatedSession) => {
      useDailyFlowStore.getState().reconcileTimer(session, lastSession, relatedSession)
    },
    user,
    currentSession,
    restoreSession,
    setSessionType,
    emitSessionSync,
    ignoreSessionIdRef: lastStoppedSessionIdRef,
    busy: isStarting || isStopping || isPausing || isResuming,
    onRemoteMode: type => setIsTimeTrackerMode(type === SessionType.TIME_TRACKING),
    onRemoteEnd: (completed, type) => {
      clearAutoStart()
      if (completed) completeSession()
      else cancelSession()
      const completedCount = useTimerStore.getState().completedSessions
      const nextType = completed && type === SessionType.WORK
        ? completedCount > 0 && completedCount % useTimerStore.getState().longBreakAfter === 0 ? SessionType.LONG_BREAK : SessionType.SHORT_BREAK
        : SessionType.WORK
      setSessionType(nextType)
      previewSessionType(isTimeTrackerMode ? SessionType.TIME_TRACKING : nextType)
    },
  })

  const { showNotification, playSound } = useNotifications(
    notificationEnabled,
    soundEnabled,
    soundVolume,
    user?.settings?.startSound,
    user?.settings?.stopSound
  )

  const filteredTaskOptions = useMemo(() => {
    const query = taskSearch.trim().toLowerCase()
    const sorted = [...taskOptions].sort((a, b) => (b.focusMinutes ?? 0) - (a.focusMinutes ?? 0))
    if (!query) {
      return sorted
    }

    return sorted.filter((taskOption) => {
      const haystack = `${taskOption.title} ${taskOption.projectTitle ?? ''} ${taskOption.description ?? ''}`.toLowerCase()
      return haystack.includes(query)
    })
  }, [taskOptions, taskSearch])

  const handleTaskSelect = (taskOption: TaskOption | null) => {
    setSelectedTask(taskOption)

    setIsTaskMenuOpen(false)
  }

  useEffect(() => {
    setSettingsForm({
      workDuration,
      shortBreak,
      longBreak,
      longBreakAfter,
    })
  }, [workDuration, shortBreak, longBreak, longBreakAfter, setSettingsForm])

  useEffect(() => {
    completedSessionIdRef.current = null
  }, [currentSession?.id])

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }

    try {
      localStorage.setItem('pomodoro:autoStartEnabled', String(isAutoStartEnabled))
      localStorage.setItem('pomodoro:timeTrackerMode', String(isTimeTrackerMode))
      const preferencesPayload = JSON.stringify({
        notificationEnabled,
        soundEnabled,
        soundVolume,
      })
      localStorage.setItem('pomodoro:preferences', preferencesPayload)
    } catch (error) {
      console.warn('Failed to persist Pomodoro preferences', error)
    }
  }, [isAutoStartEnabled, isTimeTrackerMode, notificationEnabled, soundEnabled, soundVolume])

  useEffect(() => {
    if (useTimerStore.getState().currentSession) return
    const preset = studyScene ? studySettings(studyScene) : initialSettings
    const key = studyScene ?? (presentation === 'aesthetic' ? 'aesthetic' : initialSettings ? idleTitle : '')
    if (preset) {
      if (appliedInitialSettings.current !== key) {
        appliedInitialSettings.current = key
        initializeWithSettings(preset)
        previewSessionType(isTimeTrackerMode ? SessionType.TIME_TRACKING : sessionType)
      }
      return
    }
    const leavingPreset = Boolean(appliedInitialSettings.current)
    appliedInitialSettings.current = ''
    if (leavingPreset && !user?.settings) {
      initializeWithSettings({ workDuration: 25, shortBreak: 5, longBreak: 15, longBreakAfter: 4 })
      previewSessionType(isTimeTrackerMode ? SessionType.TIME_TRACKING : sessionType)
    }
    if (!user?.settings) {
      try {
        const stored = localStorage.getItem(TIMER_SETTINGS_STORAGE_KEY)
        if (stored) {
          const settings = JSON.parse(stored) as TimerSettingsForm
          if (isValidTimerDurations(settings)) {
            initializeWithSettings(settings)
            previewSessionType(isTimeTrackerMode ? SessionType.TIME_TRACKING : sessionType)
          }
        }
      } catch { /* Unavailable or invalid guest storage keeps default durations. */ }
      return
    }

    initializeWithSettings({
      workDuration: user.settings.workDuration,
      shortBreak: user.settings.shortBreak,
      longBreak: user.settings.longBreak,
      longBreakAfter: user.settings.longBreakAfter,
    })
    previewSessionType(isTimeTrackerMode ? SessionType.TIME_TRACKING : sessionType)

  }, [studyScene, presentation, idleTitle, user?.settings, currentSession, initializeWithSettings, initialSettings, previewSessionType, isTimeTrackerMode, sessionType])

  useEffect(() => {
    if (user?.settings) {
      setNotificationEnabled(user.settings.notificationsEnabled)
      setSoundEnabled(user.settings.soundEnabled)
      setSoundVolume(user.settings.soundVolume)
      return
    }

    setNotificationEnabled(true)
    setSoundEnabled(true)
    setSoundVolume(0.5)
  }, [
    setNotificationEnabled,
    setSoundEnabled,
    setSoundVolume,
    user?.settings,
  ])

  const getSessionTypeLabel = useCallback((type: SessionType): string => {
    switch (type) {
      case SessionType.WORK:
        return t.timer.work
      case SessionType.SHORT_BREAK:
        return t.timer.shortBreak
      case SessionType.LONG_BREAK:
        return t.timer.longBreak
      case SessionType.TIME_TRACKING:
        return t.timer.timeTracking
      default:
        return t.timer.work
    }
  }, [t])

  const timeTrackerDurationSeconds = TIME_TRACKER_DURATION_MINUTES * 60
  useEffect(() => {
    if (studyScene && !currentSession && !isProMember && (isTimeTrackerMode || sessionType === SessionType.TIME_TRACKING)) {
      setIsTimeTrackerMode(false)
      setSessionType(SessionType.WORK)
      previewSessionType(SessionType.WORK)
    }
  }, [studyScene, currentSession, isProMember, isTimeTrackerMode, sessionType, setIsTimeTrackerMode, setSessionType, previewSessionType])
  const activeSessionType = currentSession?.type ?? (isTimeTrackerMode ? SessionType.TIME_TRACKING : sessionType)
  const isTimeTrackingSession = activeSessionType === SessionType.TIME_TRACKING
  const timerDisplaySeconds = isTimeTrackingSession
    ? Math.max(0, currentSession ? timeTrackerDurationSeconds - timeRemaining : 0)
    : timeRemaining

  // The shared workspace owns the tab title while it is on screen.
  useEffect(() => {
    if (!target || sharedFocus) return
    if (isRunning && currentSession && (timeRemaining > 0 || isTimeTrackingSession)) {
      const timeStr = formatTime(timerDisplaySeconds)
      const sessionLabel = getSessionTypeLabel(activeSessionType as SessionType)
      document.title = `${timeStr} - ${sessionLabel} | Pomo Cowork`
    } else {
      document.title = idleTitle
    }
  }, [target, sharedFocus, idleTitle, getSessionTypeLabel, isRunning, currentSession, timeRemaining, timerDisplaySeconds, activeSessionType, isTimeTrackingSession])

  const getSessionDuration = useCallback((type: SessionType): number => {
    switch (type) {
      case SessionType.WORK:
        return workDuration
      case SessionType.SHORT_BREAK:
        return shortBreak
      case SessionType.LONG_BREAK:
        return longBreak
      case SessionType.TIME_TRACKING:
        return TIME_TRACKER_DURATION_MINUTES
      default:
        return workDuration
    }
  }, [workDuration, shortBreak, longBreak])

  const initiateSession = useCallback(async (type: SessionType): Promise<void> => {
    if (sharedFocus) return
    if (dailyFlow && (useDailyFlowStore.getState().data.phase !== 'focus' || useDailyFlowStore.getState().error === 'conflict' || useDailyFlowStore.getState().error === 'invalid')) return
    const flow = useDailyFlowStore.getState().data
    const flowTitle = dailyFlow ? flow.tasks.find(task => task.id === flow.queue[0])?.title : undefined
    const requestId = ++startRequestIdRef.current
    const duration = getSessionDuration(type)
    // A task can change during the delay between a break and auto-start.
    const taskTitle = dailyFlow ? flowTitle : useTimerStore.getState().selectedTask?.title
    const taskName =
      type === SessionType.TIME_TRACKING
        ? taskTitle || t.timer.timeTracking
        : type === SessionType.WORK
          ? taskTitle || t.timer.workSession
          : getSessionTypeLabel(type)

    const userId = user?.id || getOrCreateAnonymousId()
    const username = user?.username || getAnonymousUsername()

    const optimisticStartedAt = new Date().toISOString()
    const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2)}`

    try {
      // Optimistic local start (don't wait for network)
      startSession(taskName, duration, type, tempId, currentRoomId, dailyFlow)
      playSound('start')

      sendMessageToServiceWorker({
        type: 'START_TIMER',
        payload: {
          sessionId: tempId,
          duration,
          timeRemaining: duration * 60,
          startedAt: optimisticStartedAt,
        },
      })

      const dbSession = await sessionService.create({
        task: taskName,
        standaloneTask: dailyFlow,
        duration,
        type,
        roomId: currentRoomId,
        anonymousId: user ? undefined : userId,
        startedAt: optimisticStartedAt,
      })
      void mutateSessions()
      if (requestId !== startRequestIdRef.current) {
        void sessionService
          .update(dbSession.id, {
            status: SessionStatus.CANCELLED,
            endedAt: new Date().toISOString(),
            pausedAt: null,
            timeRemaining: useTimerStore.getState().timeRemaining,
          })
          .catch((error) => {
            console.error('Failed to cancel superseded session:', error)
          })
        return
      }

      // Swap temp sessionId -> real one (store + SW)
      useTimerStore.setState((state) => {
        if (state.currentSession?.id !== tempId) return state
        return {
          ...state,
          currentSession: {
            ...state.currentSession,
            id: dbSession.id,
            projectId: dbSession.projectId,
            workProjectId: dbSession.workProjectId,
            taskRecordId: dbSession.taskRecordId,
            projectName: dbSession.projectName,
            startedAt: optimisticStartedAt,
          },
        }
      })

      sendMessageToServiceWorker({
        type: 'UPDATE_SESSION_ID',
        payload: {
          oldSessionId: tempId,
          newSessionId: dbSession.id,
          startedAt: optimisticStartedAt,
        },
      })

      const sessionData = {
        id: dbSession.id,
        roomId: currentRoomId,
        task: taskName,
        duration,
        type,
        userId,
        username,
        avatarUrl: user?.avatarUrl,
        timeRemaining: duration * 60,
        startedAt: optimisticStartedAt,
        status: SessionStatus.ACTIVE,
      }

      emitSessionStart(sessionData)
    } catch (error) {
      console.error('Failed to initiate session:', error)
      if (requestId !== startRequestIdRef.current) {
        return
      }
      if (error instanceof Error && error.message === 'TIMER_CONFLICT') {
        if (useTimerStore.getState().currentSession?.id === tempId) {
          cancelSession()
          sendMessageToServiceWorker({ type: 'STOP_TIMER' })
        }
        void mutateSessions()
        return
      }
      // Already started optimistically; keep running.
    }
  }, [
    dailyFlow,
    currentRoomId,
    emitSessionStart,
    getSessionDuration,
    getSessionTypeLabel,
    sharedFocus,
    mutateSessions,
    cancelSession,
    playSound,
    startSession,
    t.timer.timeTracking,
    t.timer.workSession,
    user,
  ])

  const handleSessionTypeChange = (type: SessionType) => {
    if (currentSession) return
    clearAutoStart()
    setSessionType(type)
    previewSessionType(type)
  }

  const openSettings = () => {
    if (themed) document.dispatchEvent(new Event('pomo:leave-stage'))
    setStatsDraft(null)
    setSettingsSaveError('')
    setSettingsForm({
      workDuration,
      shortBreak,
      longBreak,
      longBreakAfter,
    })
    setIsSettingsOpen(true)
  }

  const handleSettingsChange = (key: keyof TimerSettingsForm, value: number) => {
    updateSettingsForm(key, value)
  }

  const handleSettingsSave = async () => {
    const normalized: TimerSettingsForm = {
      workDuration: Math.min(60, Math.max(1, Math.round(settingsForm.workDuration))),
      shortBreak: Math.min(30, Math.max(1, Math.round(settingsForm.shortBreak))),
      longBreak: Math.min(60, Math.max(1, Math.round(settingsForm.longBreak))),
      longBreakAfter: Math.min(10, Math.max(2, Math.round(settingsForm.longBreakAfter))),
    }

    setSettingsSaveError('')
    try {
      await saveTimerDurations(normalized, { soundEnabled, soundVolume, notificationsEnabled: notificationEnabled })
      if (statsDraft) {
        const prefs = useFocusPreferencesStore.getState()
        if (prefs.syncStatus === 'saving' || prefs.syncStatus === 'loading') throw new Error('BUSY')
        await prefs.update(timerStatsPatch(statsDraft))
        if (useFocusPreferencesStore.getState().syncStatus === 'error') throw new Error('SAVE_FAILED')
      }
    } catch {
      setSettingsSaveError(t.settingsModal.saveFailed)
      return
    }
    setSettingsForm(normalized)

    if (!currentSession) {
      previewSessionType(isTimeTrackerMode ? SessionType.TIME_TRACKING : sessionType)
    }

    setIsSettingsOpen(false)
  }

  useEffect(() => {
    if (dailyFlow && flowRestorePending) void mutateSessions().catch(() => {})
  }, [dailyFlow, flowRestorePending, flowRestoreSessionId, mutateSessions])

  const getNextSessionType = useCallback((completedType: SessionType): SessionType => {
    // Get fresh state from store to avoid stale closures
    const { completedSessions: currentCompletedSessions, longBreakAfter: currentLongBreakAfter } = useTimerStore.getState()
    
    // After work session → break (short or long depending on count)
    if (completedType === SessionType.WORK) {
      // Use current count from store (already incremented by completeSession)
      // Long break after every N work sessions
      if (currentCompletedSessions > 0 && currentCompletedSessions % currentLongBreakAfter === 0) {
        return SessionType.LONG_BREAK
      }
      return SessionType.SHORT_BREAK
    }
    
    // After any break → work
    if (
      completedType === SessionType.SHORT_BREAK || 
      completedType === SessionType.LONG_BREAK
    ) {
      return SessionType.WORK
    }
    
    // Default fallback (e.g., after time tracking)
    return SessionType.WORK
  }, []) // No dependencies - always reads fresh from store

  const formatTime = (seconds: number): string => {
    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = seconds % 60
    return `${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`
  }

  const handleStart = async (focusTask?: TaskOption, forceFocus = false) => {
    if (flowBlocked || sharedFocus) return
    if (focusTask && (useTimerStore.getState().currentSession || focusTask.completed)) return
    // Prevent multiple rapid clicks (throttled)
    if (isStarting || !canTriggerAction()) return

    if (focusTask) setSelectedTask(focusTask)
    
    clearAutoStart()

    const requestId = ++startRequestIdRef.current

    setIsStarting(true)

    try {
      const startType = forceFocus ? SessionType.WORK : isTimeTrackerMode ? SessionType.TIME_TRACKING : focusTask ? SessionType.WORK : sessionType
      if (forceFocus || (focusTask && !isTimeTrackerMode)) setSessionType(SessionType.WORK)
      if (forceFocus) setIsTimeTrackerMode(false)

      // If there's already an active session, silently end it first
      if (currentSession && !focusTask) {
        const sessionId = currentSession.id
        const currentTimeRemaining = useTimerStore.getState().timeRemaining
        
        // Stop local timer
        cancelSession()
        
        // Stop Service Worker timer
        sendMessageToServiceWorker({
          type: 'STOP_TIMER',
        })
        
        // End session quietly (this will be replaced by new session immediately)
        emitSessionEnd(sessionId, 'reset')
        
        // Update session in database in background (don't block new start)
        void sessionService
          .update(sessionId, {
            status: SessionStatus.CANCELLED,
            endedAt: new Date().toISOString(),
            pausedAt: null,
            timeRemaining: currentTimeRemaining,
          })
          .then(() => mutateSessions())
          .catch((error) => {
            console.error('Failed to update previous session:', error)
          })
      }

      const duration = getSessionDuration(startType)
      const flow = useDailyFlowStore.getState().data
      const flowTitle = dailyFlow ? flow.tasks.find(task => task.id === flow.queue[0])?.title : undefined
      const taskTitle = dailyFlow ? flowTitle : useTimerStore.getState().selectedTask?.title
      const taskName = startType === SessionType.WORK || startType === SessionType.TIME_TRACKING
        ? taskTitle || getSessionTypeLabel(startType)
        : getSessionTypeLabel(startType)

      // Get user ID or anonymous ID
      const userId = user?.id || getOrCreateAnonymousId()
      const username = user?.username || getAnonymousUsername()

      const optimisticStartedAt = new Date().toISOString()
      const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2)}`

      // Optimistic local start (don't wait for network)
      startSession(taskName, duration, startType, tempId, currentRoomId, dailyFlow)
      if (soundEnabled) {
        void prepareNotificationSound().catch(error => console.error('Failed to prepare timer audio:', error))
      }

      sendMessageToServiceWorker({
        type: 'START_TIMER',
        payload: {
          sessionId: tempId,
          duration,
          timeRemaining: duration * 60,
          startedAt: optimisticStartedAt,
        },
      })

      // Create session in database first
      try {
        const sessionPayload: SessionData = {
          task: taskName,
          standaloneTask: dailyFlow,
          duration,
          type: startType,
          roomId: currentRoomId,
          anonymousId: user ? undefined : userId,
          startedAt: optimisticStartedAt,
        }

        const dbSession = await sessionService.create(sessionPayload)
        void mutateSessions()
        if (requestId !== startRequestIdRef.current) {
          void sessionService
            .update(dbSession.id, {
              status: SessionStatus.CANCELLED,
              endedAt: new Date().toISOString(),
              pausedAt: null,
              timeRemaining: useTimerStore.getState().timeRemaining,
            })
            .catch((error) => {
              console.error('Failed to cancel superseded session:', error)
            })
          return
        }

        // Swap temp sessionId -> real one (store + SW)
        useTimerStore.setState((state) => {
          if (state.currentSession?.id !== tempId) return state
          return {
            ...state,
            currentSession: {
              ...state.currentSession,
              id: dbSession.id,
              projectId: dbSession.projectId,
            workProjectId: dbSession.workProjectId,
            taskRecordId: dbSession.taskRecordId,
            projectName: dbSession.projectName,
              startedAt: optimisticStartedAt,
            },
          }
        })

        sendMessageToServiceWorker({
          type: 'UPDATE_SESSION_ID',
          payload: {
            oldSessionId: tempId,
            newSessionId: dbSession.id,
            startedAt: optimisticStartedAt,
          },
        })
        
        // Emit to WebSocket with real session ID
        const sessionData = {
          id: dbSession.id,
          roomId: currentRoomId,
          task: taskName,
          duration,
          type: startType,
          userId,
          username,
          avatarUrl: user?.avatarUrl,
          timeRemaining: duration * 60,
          startedAt: optimisticStartedAt,
          status: SessionStatus.ACTIVE,
        }
        
        emitSessionStart(sessionData)
      } catch (error) {
        console.error('Failed to create session:', error)
        if (error instanceof Error && error.message === 'TIMER_CONFLICT') {
          if (useTimerStore.getState().currentSession?.id === tempId) {
            cancelSession()
            sendMessageToServiceWorker({ type: 'STOP_TIMER' })
          }
          void mutateSessions()
        }
        // Already started optimistically; keep running.
      }
    } finally {
      // Add minimum delay to prevent too rapid clicks
      setTimeout(() => {
        setIsStarting(false)
      }, 500)
    }
  }

  const taskStartRef = useRef(handleStart)
  useEffect(() => { taskStartRef.current = handleStart })
  useEffect(() => {
    const startTask = async (task: TaskOption) => {
      const store = useTimerStore.getState()
      const currentTask = store.taskOptions.find(item => item.id === task.id)
      if (!currentTask || currentTask.completed || store.currentSession || useTimerActionsStore.getState().busy) return
      if (currentTask.parentId && store.taskOptions.find(item => item.id === currentTask.parentId)?.completed) return
      await taskStartRef.current(currentTask)
    }
    useTimerActionsStore.setState({ startTask })
    return () => {
      if (useTimerActionsStore.getState().startTask === startTask) useTimerActionsStore.setState({ startTask: null, startFocus: null, stopSession: null, busy: false })
    }
  }, [])
  useEffect(() => {
    useTimerActionsStore.setState({ busy: isStarting || isStopping || isPausing || isResuming })
  }, [isStarting, isStopping, isPausing, isResuming])

  const handlePause = async () => {
    if (!currentSession || currentSession.status === SessionStatus.PAUSED) {
      return
    }

    if (currentSession.id.startsWith('temp_')) {
      return
    }

    if (isPausing || !canTriggerAction()) return

    setIsPausing(true)
    clearAutoStart()

    const sessionSnapshot = currentSession
    const sessionId = sessionSnapshot.id
    const currentTimeRemaining = useTimerStore.getState().timeRemaining
    const userId = user?.id || getOrCreateAnonymousId()
    const username = user?.username || getAnonymousUsername()
    const avatarUrl = user?.avatarUrl

    try {
      pauseSession()

      sendMessageToServiceWorker({
        type: 'PAUSE_TIMER',
      })

      emitSessionPause(sessionId)

      const pausedSession = useTimerStore.getState().currentSession

      emitSessionSync({
        id: sessionId,
        roomId: sessionSnapshot.roomId ?? null,
        task: sessionSnapshot.task,
        duration: sessionSnapshot.duration,
        type: sessionSnapshot.type,
        userId,
        username,
        avatarUrl,
        timeRemaining: currentTimeRemaining,
        startedAt: pausedSession?.startedAt ?? sessionSnapshot.startedAt,
        status: SessionStatus.PAUSED,
      })

      await sessionService.update(sessionId, {
        status: SessionStatus.PAUSED,
        pausedAt: new Date().toISOString(),
        timeRemaining: currentTimeRemaining,
      })
      void mutateSessions()
    } catch (error) {
      console.error('Failed to pause session:', error)
      resumeSession()

      const resumedSession = useTimerStore.getState().currentSession
      const resumedStartedAt = resumedSession?.startedAt ?? sessionSnapshot.startedAt

      sendMessageToServiceWorker({
        type: 'RESUME_TIMER',
        payload: {
          timeRemaining: currentTimeRemaining,
          startedAt: resumedStartedAt,
        },
      })

      emitSessionSync({
        id: sessionId,
        roomId: sessionSnapshot.roomId ?? null,
        task: sessionSnapshot.task,
        duration: sessionSnapshot.duration,
        type: sessionSnapshot.type,
        userId,
        username,
        avatarUrl,
        timeRemaining: currentTimeRemaining,
        startedAt: resumedStartedAt,
        status: SessionStatus.ACTIVE,
      })
    } finally {
      setTimeout(() => {
        setIsPausing(false)
      }, 300)
    }
  }

  const handleResume = async () => {
    if (!currentSession || currentSession.status !== SessionStatus.PAUSED) {
      return
    }

    if (isResuming || !canTriggerAction()) return

    setIsResuming(true)

    const sessionSnapshot = currentSession
    const sessionId = sessionSnapshot.id
    const currentTimeRemaining = useTimerStore.getState().timeRemaining
    const userId = user?.id || getOrCreateAnonymousId()
    const username = user?.username || getAnonymousUsername()
    const avatarUrl = user?.avatarUrl

    try {
      resumeSession()

      const resumedSession = useTimerStore.getState().currentSession
      const resumedStartedAt = resumedSession?.startedAt ?? new Date().toISOString()

      sendMessageToServiceWorker({
        type: 'RESUME_TIMER',
        payload: {
          timeRemaining: currentTimeRemaining,
          startedAt: resumedStartedAt,
        },
      })

      emitSessionSync({
        id: sessionId,
        roomId: sessionSnapshot.roomId ?? null,
        task: sessionSnapshot.task,
        duration: sessionSnapshot.duration,
        type: sessionSnapshot.type,
        userId,
        username,
        avatarUrl,
        timeRemaining: currentTimeRemaining,
        startedAt: resumedStartedAt,
        status: SessionStatus.ACTIVE,
      })

      await sessionService.update(sessionId, {
        status: SessionStatus.ACTIVE,
        pausedAt: null,
        timeRemaining: currentTimeRemaining,
        startedAt: resumedStartedAt,
      })
      void mutateSessions()
    } catch (error) {
      console.error('Failed to resume session:', error)
      pauseSession()
      sendMessageToServiceWorker({
        type: 'PAUSE_TIMER',
      })
      const pausedSession = useTimerStore.getState().currentSession
      emitSessionPause(sessionId)
      emitSessionSync({
        id: sessionId,
        roomId: sessionSnapshot.roomId ?? null,
        task: sessionSnapshot.task,
        duration: sessionSnapshot.duration,
        type: sessionSnapshot.type,
        userId,
        username,
        avatarUrl,
        timeRemaining: currentTimeRemaining,
        startedAt: pausedSession?.startedAt ?? sessionSnapshot.startedAt,
        status: SessionStatus.PAUSED,
      })
    } finally {
      setTimeout(() => {
        setIsResuming(false)
      }, 300)
    }
  }

  const handleStop = async (force = false) => {
    // Prevent multiple rapid clicks (throttled)
    if (isStopping || (!force && !canTriggerAction())) return
    
    clearAutoStart()
    startRequestIdRef.current += 1

    const previousSessionType = currentSession?.type ?? sessionType
    setIsStopping(true)

    try {
      if (currentSession) {
        const sessionId = currentSession.id
        lastStoppedSessionIdRef.current = sessionId
        const startedAtMs = currentSession.startedAt ? new Date(currentSession.startedAt).getTime() : null
        const isEarlyStop = startedAtMs ? Date.now() - startedAtMs < 60 * 1000 : false
        const currentTimeRemaining = useTimerStore.getState().timeRemaining

        const elapsedSeconds = (() => {
          if (currentSession.type === SessionType.TIME_TRACKING) {
            // Time tracking uses a long countdown; elapsed is derived from remaining (pause-safe).
            return Math.max(0, timeTrackerDurationSeconds - currentTimeRemaining)
          }

          // Regular sessions: derive elapsed from remaining (pause-safe).
          return Math.max(0, currentSession.duration * 60 - currentTimeRemaining)
        })()

        const elapsedMinutes = Math.max(0, Math.round(elapsedSeconds / 60))
        
        // Optimistically stop timer immediately
        cancelSession()
        
        // Stop Service Worker timer
        sendMessageToServiceWorker({
          type: 'STOP_TIMER',
        })
        
        emitSessionEnd(sessionId, 'manual', {
          removeActivity: isEarlyStop,
        })
        
        // Update session in database in background
        try {
          const updatePayload: Record<string, any> = {
            status: SessionStatus.CANCELLED,
            endedAt: new Date().toISOString(),
            pausedAt: null,
            timeRemaining: currentTimeRemaining,
          }

          if (currentSession.type === SessionType.TIME_TRACKING) {
            updatePayload.duration = elapsedMinutes
          }

          await sessionService.update(sessionId, updatePayload)
          if (currentSession.type === SessionType.TIME_TRACKING) {
            usePetStore.getState().reward(sessionId, Math.floor(elapsedSeconds / 60))
          }
          void mutateSessions()
        } catch (error) {
          console.error('Failed to update session:', error)
        }
      } else {
        lastStoppedSessionIdRef.current = null
        cancelSession()
      }
    } finally {
      if (previousSessionType === SessionType.SHORT_BREAK || previousSessionType === SessionType.LONG_BREAK) {
        setSessionType(SessionType.WORK)
        previewSessionType(SessionType.WORK)
      }

      // Add minimum delay to prevent too rapid clicks
      setTimeout(() => {
        setIsStopping(false)
      }, 500)
    }
  }

  const flowActionRef = useRef({ start: () => handleStart(undefined, true), stop: () => handleStop(true) })
  useEffect(() => { flowActionRef.current = { start: () => handleStart(undefined, true), stop: () => handleStop(true) } })
  useEffect(() => {
    if (!dailyFlow) return
    const startFocus = () => flowActionRef.current.start()
    const stopSession = () => flowActionRef.current.stop()
    useTimerActionsStore.setState({ startFocus, stopSession })
    return () => {
      if (useTimerActionsStore.getState().startFocus === startFocus) useTimerActionsStore.setState({ startFocus: null, stopSession: null })
    }
  }, [dailyFlow])

  const handleSessionComplete = useCallback(async () => {
    clearAutoStart()
    if (!currentSession) {
      return
    }

    if (completedSessionIdRef.current === currentSession.id) {
      return
    }

    completedSessionIdRef.current = currentSession.id
    playSound('end')

    const completedType = currentSession.type
    const sessionSnapshot = currentSession
    const sceneSession = origin.current?.id === sessionSnapshot.id ? origin.current.themed : themed
    let saved = false

    try {
      saved = Boolean(await sessionService.complete(sessionSnapshot.id))
      if (completedType === SessionType.WORK || completedType === SessionType.TIME_TRACKING) {
        usePetStore.getState().reward(sessionSnapshot.id, sessionSnapshot.duration)
      }
      void mutateSessions()

      console.log('Checking pomodoro increment conditions:', {
        completedType,
        isWork: completedType === SessionType.WORK,
        selectedTask,
      })
      
      if (
        completedType === SessionType.WORK &&
        !dailyFlow &&
        selectedTask &&
        (sessionSnapshot.taskRecordId === selectedTask.id || sessionSnapshot.workProjectId === selectedTask.id)
      ) {
        try {
          console.log('Incrementing pomodoro for task:', selectedTask.id)
          await taskService.incrementPomodoro(selectedTask.id)
          console.log('Pomodoro counter incremented successfully for task:', selectedTask.id)
        } catch (error) {
          console.error('Failed to increment task pomodoro:', error)
        }
      } else {
        console.log('Skipping pomodoro increment - conditions not met')
      }
    } catch (error) {
      console.error('Failed to update session:', error)
    }
    
    emitSessionEnd(sessionSnapshot.id, 'completed')
    
    completeSession()

    const auth = useAuthStore.getState()
    if (
      completedType === SessionType.WORK &&
      !auth.isLoading &&
      (!auth.isAuthenticated || auth.user?.isAnonymous) &&
      saved && recordGuestFocusCompletion(sessionSnapshot.id, sceneSession)
    ) {
      setGuestMinutes(sceneSession ? sessionSnapshot.duration : undefined)
      setIsGuestSignupOpen(true)
    }

    const nextType = getNextSessionType(completedType)
    setSessionType(nextType)

    const storeState = useTimerStore.getState()
    const pendingSession = storeState.currentSession
    const pendingTime = storeState.timeRemaining

    if (!pendingSession && pendingTime !== getSessionDuration(nextType) * 60) {
      previewSessionType(nextType)
    }

    if (onSessionComplete) {
      console.log('Calling onSessionComplete callback')
      await onSessionComplete()
      console.log('onSessionComplete callback finished')
    }

    const completionTitle = (() => {
      switch (completedType) {
        case SessionType.WORK:
          return t.timer.workCompleted
        case SessionType.SHORT_BREAK:
          return t.timer.shortBreakCompleted
        case SessionType.LONG_BREAK:
          return t.timer.longBreakCompleted
        default:
          return `${getSessionTypeLabel(completedType)} ${t.timer.completed}`
      }
    })()

    const nextLabel = getSessionTypeLabel(nextType)
    const notificationBody = isAutoStartEnabled
      ? `${nextLabel} ${t.timer.nextUp}`
      : t.timer.nextSessionReady

    showNotification(completionTitle, notificationBody)

    if (isAutoStartEnabled) {
      scheduleAutoStart(() => initiateSession(nextType))
      return
    }

    clearAutoStart()
    previewSessionType(nextType)
  }, [
    dailyFlow,
    clearAutoStart,
    completeSession,
    currentSession,
    emitSessionEnd,
    getNextSessionType,
    getSessionDuration,
    getSessionTypeLabel,
    initiateSession,
    isAutoStartEnabled,
    onSessionComplete,
    themed,
    playSound,
    previewSessionType,
    scheduleAutoStart,
    selectedTask,
    showNotification,
    setSessionType,
    mutateSessions,
    t.timer.longBreakCompleted,
    t.timer.completed,
    t.timer.nextSessionReady,
    t.timer.nextUp,
    t.timer.shortBreakCompleted,
    t.timer.workCompleted,
  ])

  useTimerSync({
    timerWindow: pictureInPicture.pipWindow,
    currentSession,
    isRunning,
    onSessionComplete: handleSessionComplete,
    emitTimerTick,
  })

  const handleVisibilityRecalculate = useCallback(() => {
    const session = useTimerStore.getState().currentSession
    const running = useTimerStore.getState().isRunning

    if (session && running) {
      const startTime = new Date(session.startedAt).getTime()
      const now = Date.now()
      const elapsed = Math.floor((now - startTime) / 1000)
      const totalDuration = session.duration * 60
      const newTimeRemaining = Math.max(0, totalDuration - elapsed)

      const currentTimeRemaining = useTimerStore.getState().timeRemaining

      if (Math.abs(newTimeRemaining - currentTimeRemaining) > 2) {
        useTimerStore.setState({ timeRemaining: newTimeRemaining })
        console.log('Time recalculated on tab focus:', newTimeRemaining)
      }

      if (newTimeRemaining === 0) {
        handleSessionComplete()
      }
    }
  }, [handleSessionComplete])

  usePageVisibility(handleVisibilityRecalculate)

  const getSessionTypeColor = (type: SessionType): string => {
    switch (type) {
      case SessionType.WORK:
        return 'text-primary-600'
      case SessionType.SHORT_BREAK:
        return 'text-secondary-600'
      case SessionType.LONG_BREAK:
        return 'text-blue-600'
      case SessionType.TIME_TRACKING:
        return 'text-indigo-600'
      default:
        return 'text-primary-600'
    }
  }

  const isPaused = currentSession?.status === SessionStatus.PAUSED
  const timerActions = {
    stopLabel: isTimeTrackingSession ? undefined : resetLabel,
    currentSession,
    onStart: () => handleStart(),
    onPause: handlePause,
    onResume: handleResume,
    onStop: () => handleStop(),
    isStarting: isStarting || flowBlocked,
    isStopping,
    isPausing,
    isResuming,
    isRunning,
    isPaused,
  }

  const progress = currentSession 
    ? isTimeTrackingSession
      ? Math.min(100, (timerDisplaySeconds / timeTrackerDurationSeconds) * 100)
      : ((currentSession.duration * 60 - timeRemaining) / (currentSession.duration * 60)) * 100
    : 0

  const styleProgress = isTimeTrackingSession ? null : progress
  const displayedTime = formatTime(timerDisplaySeconds)
  const sessionLabel = getSessionTypeLabel(activeSessionType)

  const overlays = <>
    <MinimalTimer open={isHomePage && !sharedFocus && minimalTimerEnabled && minimalTimerVisible} onClose={() => setMinimalTimerVisible(false)}
      progress={styleProgress} onOpenSettings={openSettings}
      actions={timerActions} formattedTime={displayedTime}
      sessionLabel={sessionLabel}
      sessionType={activeSessionType} onSessionTypeChange={handleSessionTypeChange} />
    <TimerPictureInPicture
      controller={pictureInPicture}
      triggerTarget={target && !presentation ? pictureInPictureAnchor : null}
      focusTaskLabel={flowTaskTitle}
      actions={timerActions}
      formattedTime={displayedTime}
      sessionLabel={sessionLabel}
      sessionType={activeSessionType}
      selectedTask={selectedTask}
      taskOptions={filteredTaskOptions}
      onSelectTask={handleTaskSelect}
      progress={progress}
      isTimeTracking={isTimeTrackingSession}
    />
      <SettingsModal
        isOpen={isSettingsOpen}
        statsPosition={showStats ? statsDraft ?? statsPosition : undefined}
        onStatsPositionChange={setStatsDraft}
        settings={settingsForm}
        saveError={settingsSaveError}
        onChange={handleSettingsChange}
        onSave={handleSettingsSave}
        onClose={() => setIsSettingsOpen(false)}
        isTimerRunning={isTimerRunning}
        isAutoStartEnabled={isAutoStartEnabled}
        onToggleAutoStart={() => setIsAutoStartEnabled((prev) => !prev)}
        isTimeTrackerMode={isTimeTrackerMode}
        onToggleTimeTrackerMode={async () => {
          if (isTimerRunning || isStarting || isStopping || isPausing || isResuming) {
            return
          }

          const nextValue = !isTimeTrackerMode
          clearAutoStart()

          if (currentSession) {
            await handleStop(true)
          }

          const nextType = nextValue ? SessionType.TIME_TRACKING : SessionType.WORK
          setSessionType(nextType)
          setIsTimeTrackerMode(nextValue)
          previewSessionType(nextType)
        }}
        onOpenPaywall={openPaywallOrRegister}
        isProMember={isProMember}
      />

      {isPaywallOpen && <PaywallModal feature="tracker" onClose={() => setIsPaywallOpen(false)} />}
      <GuestSignupModal
        minutes={guestMinutes}
        open={isGuestSignupOpen && (!isAuthenticated || Boolean(user?.isAnonymous)) && !isAuthModalOpen}
        onClose={() => setIsGuestSignupOpen(false)}
        onSignUp={() => {
          document.dispatchEvent(new Event('pomo:leave-stage'))
          setIsGuestSignupOpen(false)
          setIsAuthModalOpen(true)
        }}
      />
      <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} initialMode="register" />

  </>

  const [displayedMinutes, displayedSeconds] = displayedTime.split(':')
  const settingsButton = <button type="button" onClick={openSettings} className="pixel-timer-settings" aria-label={t.settingsModal.title} title={t.settingsModal.title}><Settings size={18} aria-hidden="true" /></button>

  return <>
    {target ? createPortal(studyScene ? (
      <StudyClock key={studyScene} sharedFocus={sharedFocus} backdrop={sceneBackdrop} variant={studyScene} actions={timerActions} seconds={timerDisplaySeconds}
        hasSubject={origin.current?.id === currentSession?.id && origin.current?.subject !== undefined}
        progress={progress} type={activeSessionType} home={isHomePage}
        changeMode={handleSessionTypeChange}
        toggleTracker={() => {
          if (useTimerStore.getState().currentSession || isStarting || isStopping || (!isTimeTrackingSession && !isProMember)) return
          setIsTimeTrackerMode(!isTimeTrackingSession)
          handleSessionTypeChange(isTimeTrackingSession ? SessionType.WORK : SessionType.TIME_TRACKING)
        }}
        apply={(focus, rest) => {
          if (useTimerStore.getState().currentSession) return
          clearAutoStart()
          useTimerScene.setState(state => ({ durations: { ...state.durations, [studyScene]: { focus, rest } } }))
          initializeWithSettings(studySettings(studyScene))
          previewSessionType(activeSessionType)
        }} />
    ) : Face ? <Face actions={timerActions} seconds={timerDisplaySeconds} type={activeSessionType} changeType={handleSessionTypeChange} openSettings={openSettings} />
    : sharedFocus ?? <div className="flex flex-col items-center" data-timer-panel data-timer-mode={activeSessionType}
      style={hideMainTimer ? { display: 'none' } : undefined}>
      {!hideMainTimer && <TimerAnnouncementPresence />}
      {showRoomSwitch && !hideRoomSwitch && (currentRoomId || lastRoomId) && (
        <button
          type="button"
          onClick={() => {
            if (isRoomSwitchDisabled) return
            if (currentRoomId) {
              resetToGlobal()
              return
            }

            if (!lastRoomId) return
            setCurrentRoom({ id: lastRoomId, name: lastRoomName, backgroundGradientKey: lastRoomBackgroundGradientKey })
          }}
          disabled={isRoomSwitchDisabled}
          className="mb-3 text-xs sm:text-sm text-gray-600 dark:text-slate-300 disabled:opacity-60"
          title={
            isRoomSwitchDisabled
              ? t.room.stopToSwitch
              : currentRoomId
                ? `${t.room.switchTo} ${t.room.global}`
                : `${t.room.switchTo} ${lastRoomName}`
          }
        >
          {t.room.label}:{' '}
          <span className="font-semibold underline underline-offset-2">{currentRoomId ? currentRoomName : t.room.global}</span>
        </button>
      )}

      {focusPresets && <div className="seo-tool-options" role="group" aria-label={t.timer.focus}>
        {[[50, 10], [60, 10], [90, 20]].map(([work, rest]) => <button
          type="button" key={work} disabled={Boolean(currentSession) || isStarting || isStopping}
          aria-pressed={workDuration === work && shortBreak === rest}
          onClick={() => {
            if (useTimerStore.getState().currentSession) return
            clearAutoStart()
            setIsTimeTrackerMode(false)
            setSessionType(SessionType.WORK)
            initializeWithSettings({ workDuration: work, shortBreak: rest, longBreak: 20, longBreakAfter: 4 })
          }}
        >{work} / {rest}</button>)}
      </div>}
      <TimerControls
        {...timerActions}
        sessionType={activeSessionType}
        onSessionTypeChange={handleSessionTypeChange}
        modesFirst={modesFirst}
        afterActions={modesFirst ? settingsButton : undefined}
      >
        <div className="pixel-timer-screen" ref={setPictureInPictureAnchor}
          style={{ '--timer-progress': `${Math.max(0, Math.min(100, progress))}%` } as CSSProperties}>
          {(!modesFirst || isTimeTrackingSession) && <div className="pixel-timer-status"><span className="pixel-led timer-mode-marker" aria-hidden="true" />{getSessionTypeLabel(activeSessionType)}</div>}
          {!presentation && <AppearanceSettings />}
          {!modesFirst && settingsButton}
          <div className={`pixel-timer-digits ${timerDisplaySeconds >= 6000 ? 'pixel-timer-digits-long' : ''}`} data-timer-font={timerFont} data-timer-style={timerStyle} role="timer" aria-label={sessionLabel}>
            {timerStyle === 'progress-bar' ? <span className="timer-numerals" style={{ '--timer-character-count': displayedTime.length } as CSSProperties}>
              <span className="timer-number-card">{displayedMinutes}</span>:<span className="timer-number-card">{displayedSeconds}</span>
            </span> : <TimerStyleFace moving={!isPaused} style={timerStyle} time={displayedTime} progress={styleProgress} label={sessionLabel} />}
          </div>
          {timerStyle === 'progress-bar' && !isTimeTrackingSession && <div className="pixel-timer-track" role="progressbar" aria-label={getSessionTypeLabel(activeSessionType)} aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
            {!modesFirst && Array.from({ length: 24 }, (_, i) => <span key={i} className={progress >= (i + 1) / 24 * 100 ? 'filled' : ''} />)}
          </div>}
        </div>

        {statsPosition === 'timer' && timerStats}
        {dailyFlow && restoreError && <div className="flow-error" role="alert">
          <p>{dailyFlowCopy[language].timerSyncError}</p>
          <button type="button" className="btn btn-secondary" onClick={() => { void mutateSessions().catch(() => {}) }}>{dailyFlowCopy[language].retryTimer}</button>
        </div>}
        {showProject && <ProjectPicker />}
        {showTaskPicker && currentSession && isTaskPickerDisabled && (
          <TaskSessionStatus session={currentSession} flowTaskTitle={flowTaskTitle} />
        )}
        {!dailyFlow && showTaskPicker && !isTaskPickerDisabled && <TaskPicker
          sessionType={activeSessionType}
          isDisabled={isTaskPickerDisabled}
          isOpen={isTaskMenuOpen}
          onToggle={() => setIsTaskMenuOpen((state) => !state)}
          onClose={() => setIsTaskMenuOpen(false)}
          taskPickerRef={taskPickerRef}
          taskDropdownRef={taskDropdownRef}
          selectedTask={selectedTask}
          onSelectTask={handleTaskSelect}
          filteredTaskOptions={filteredTaskOptions}
          taskSearch={taskSearch}
          onTaskSearchChange={setTaskSearch}
          hasTaskOptions={taskOptions.length > 0}
        />}
      </TimerControls>
    </div>,
    target
    ) : null}
    {statsTarget && createPortal(timerStats, statsTarget)}
    {currentSession && (!target || hideMainTimer) && (!isHomePage || !minimalTimerEnabled) && <FloatingTimer progress={styleProgress} actions={timerActions} formattedTime={displayedTime}
      sessionLabel={sessionLabel} href={returnHref} />}
    {overlays}
  </>
}

export default function PomodoroTimer(props: PomodoroTimerProps) {
  return <TimerSlot {...props} />
}
