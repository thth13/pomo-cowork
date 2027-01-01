'use client'

import { useEffect, useId, useLayoutEffect, useState, useRef, type ReactNode } from 'react'
import Link from 'next/link'
import { useAuthStore } from '@/store/useAuthStore'
import { useTimerStore } from '@/store/useTimerStore'
import { timerStatsPosition } from '@/lib/focusPreferences'
import { hasStartedTimerBefore } from '@/lib/timerOnboarding'
// import { BODY_DOUBLING_VIDEO_PATH } from '@/lib/bodyDoublingPath'
import ToolPanelPositionPicker from '@/components/ToolPanelPositionPicker'
import CommunityDialog from '@/components/CommunityDialog'
import { useToolPanelVisibility, useToolVisibility, type ToolPanelPosition } from '@/hooks/useToolVisibility'
import { useTimerScene, savedScene } from '@/store/useTimerScene'
import { isTimerScene } from '@/lib/timerScenes'
import HomeTimerScene from './HomeTimerScene'
import SceneCoworking from './SceneCoworking'
import { useFocusFriends } from './friends/useFocusFriends'
import { useHomeGroup } from './groups/useHomeGroup'
import GroupsPanel from './groups/GroupsPanel'
import TogetherDrawer from './together/TogetherDrawer'
import { useDrawer } from './together/useDrawer'
import { useHomeTimerScene } from '@/hooks/useHomeTimerScene'
import Navbar from '@/components/Navbar'
import PomodoroTimer from '@/components/PomodoroTimer'
import DailyFlow from '@/components/DailyFlow'
import WorkspaceCalendar from '@/components/WorkspaceCalendar'
import { notesCopy } from '@/lib/i18n/notes'
import { calendarCopy } from '@/lib/i18n/calendar'
import { useWorkspaceModeStore } from '@/store/useWorkspaceModeStore'
import { useFocusPreferencesStore } from '@/store/useFocusPreferencesStore'
import LatestChatPreview from '@/components/LatestChatPreview'
import ActiveSessions from '@/components/ActiveSessions'
import RoomSwitch from '@/components/RoomSwitch'
import { registerServiceWorker } from '@/lib/serviceWorker'
import dynamic from 'next/dynamic'
import ChatSkeleton from '@/components/ChatSkeleton'
const Chat = dynamic(() => import('@/components/Chat'), { ssr: false, loading: () => <ChatSkeleton /> })
import TaskList, { TaskListRef } from '@/components/TaskList'
import WorkHistory from '@/components/WorkHistory'
import TodayContribution from '@/components/TodayContribution'
import DailyGoal from '@/components/DailyGoal'
import { dailyGoalCopy } from '@/lib/i18n/dailyGoal'
import { useI18n } from '@/components/I18nProvider'
// import PocketGarden from '@/components/PocketGarden'
import { gardenCopy } from '@/lib/i18n/garden'
import { Music2, EyeOff, SlidersHorizontal, Timer, ChevronRight, UserPlus, UsersRound, Wrench, X, type LucideIcon } from 'lucide-react'
import { workspaceToolIcons } from '@/lib/workspaceToolIcons'
// import { Video } from 'lucide-react'
import Habits from '@/components/Habits'
import { habitsCopy } from '@/lib/i18n/habits'
import WorkspaceWindow from '@/components/WorkspaceWindow'
import { ChristmasPanelGarland } from '@/components/ChristmasEffects'
import { getRank } from '@/lib/ranks'
import { HOME_TITLE, ES_HOME_TITLE } from '@/lib/homeSeo'
import { useWorkspaceAudio } from '@/components/WorkspaceAudio'
import FocusSounds from '@/components/FocusSounds'
import type { PlayingTrack } from './MusicEmbed'
import musicStyles from './FocusMusicPlayer.module.css'
import FocusMusicPlayer from '@/components/FocusMusicPlayer'
import { ambientSoundsCopy } from '@/lib/i18n/ambientSounds'
import ResetWrappedNotificationButton from '@/components/wrapped/ResetWrappedNotificationButton'
import SiteLoader from '@/components/SiteLoader'

const WorkspaceNotes = dynamic(() => import('@/components/WorkspaceNotes'), { ssr: false })

const WorkspaceStats = dynamic(() => import('@/components/WorkspaceStats'), { ssr: false })

type PanelId = 'stats' | 'chat' | 'history' | 'tasks' | 'progress' | 'about' | 'habits' | 'sounds' | 'music' | 'goal' | 'calendar' | 'notes'
const WORKING_COLLAPSED_STORAGE_KEY = 'pomo:working:collapsed:v1'
const OPEN_PANELS_STORAGE_KEY = 'pomo:windows:open:v2'
const WORKSPACE_TOUR_STORAGE_KEY = 'pomo:workspace:onboarding:v1'
const hintOrder = ['working', 'tools', 'account'] as const
type HintId = typeof hintOrder[number]
const legacyHintKeys = {
  working: 'pomo:working:onboarding-dismissed:v1',
  tools: 'pomo:tools:onboarding-dismissed:v1',
  account: 'pomo:account:onboarding-dismissed:v1',
} as const

function readPendingHints(): HintId[] {
  try {
    const saved = localStorage.getItem(WORKSPACE_TOUR_STORAGE_KEY)
    if (saved !== null) {
      const pending: unknown = JSON.parse(saved)
      if (Array.isArray(pending)) return hintOrder.filter(step => pending.includes(step))
    }
    return hintOrder.filter(step => localStorage.getItem(legacyHintKeys[step]) !== 'true')
  } catch {
    return [...hintOrder]
  }
}

function WorkspaceHint({ variant, icon: Icon, title, description, onTitleClick, onNext, onDismiss }: {
  variant: HintId
  icon: LucideIcon
  title: string
  description: string
  onNext?: () => void
  onTitleClick?: () => void
  onDismiss: (element: HTMLDivElement) => void
}) {
  const { language } = useI18n()
  const copy = gardenCopy[language]
  const titleId = useId()
  const ref = useRef<HTMLDivElement>(null)
  const dismiss = () => {
    if (ref.current) onDismiss(ref.current)
  }

  return (
    <div ref={ref} className="workspace-hint" data-hint={variant} role="region"
      tabIndex={-1} aria-labelledby={titleId} aria-describedby={`${titleId}-step ${titleId}-description`} data-no-translate onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          dismiss()
        }
      }}>
      <div className="workspace-hint-header">
        <Icon size={16} className="workspace-hint-icon" aria-hidden="true" />
        <span id={titleId + '-step'} className="workspace-hint-step">
          {copy.tourStep(hintOrder.indexOf(variant) + 1, hintOrder.length)}
        </span>
        <button type="button" className="workspace-hint-close" onClick={dismiss} aria-label={copy.tourClose} title={copy.tourClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="workspace-hint-copy">
        <h2 id={titleId}>{onTitleClick
          ? <button type="button" className="workspace-hint-action" onClick={onTitleClick}>{title}</button>
          : title}</h2>
        <p id={titleId + '-description'}>{description}</p>
      </div>
      <div className="workspace-hint-footer">
        {onNext && <button type="button" className="workspace-hint-action" onClick={dismiss}>{copy.tourSkip}</button>}
        <button type="button" className="workspace-hint-primary" onClick={onNext ?? dismiss}>
          {onNext ? copy.tourNext : copy.tourDone}
        </button>
      </div>
    </div>
  )
}

const isPanelId = (value: unknown): value is PanelId =>
  value === 'stats' || value === 'chat' || value === 'history' || value === 'tasks' || value === 'progress' || value === 'habits' || value === 'sounds' || value === 'music' || value === 'goal' || value === 'calendar' || value === 'notes'

export default function HomeWorkspace({ overview, children }: { overview: ReactNode; children?: ReactNode }) {
  const isHome = children == null
  const offline = useFocusPreferencesStore(state => state.offline)
  const minimalTimerEnabled = useFocusPreferencesStore(state => isHome && state.minimalTimer)
  const scene = useHomeTimerScene()
  const themed = isHome && scene !== null
  const statsInCorner = useFocusPreferencesStore(timerStatsPosition) === 'corner' && !minimalTimerEnabled && !themed
  const minimalTimerVisible = useFocusPreferencesStore(state => state.minimalTimerVisible)
  const setMinimalTimerVisible = useFocusPreferencesStore(state => state.setMinimalTimerVisible)
  const { user, isAuthenticated, isLoading, checkAuth } = useAuthStore()
  const hasStartedTimer = useTimerStore(state => state.hasStartedTimer)
  const { t, language } = useI18n()
  const copy = gardenCopy[language]
  const { mode, setMode } = useWorkspaceModeStore()
  const ambientMixer = useWorkspaceAudio()
  const [mounted, setMounted] = useState(false)
  const [workingCollapsed, setWorkingCollapsed] = useState(false)
  const [pendingHints, setPendingHints] = useState<HintId[]>([])
  const [mobileTools, setMobileTools] = useState(false)
  const [toolSettingsAnchor, setToolSettingsAnchor] = useState<ToolPanelPosition | null>(null)
  const savedToolPanel = useToolPanelVisibility()
  const toolPanel = isHome ? savedToolPanel : { ...savedToolPanel, position: 'left' as const }
  const horizontalDock = toolPanel.position === 'top' || toolPanel.position === 'bottom'
  const toolsInMenu = mobileTools && !horizontalDock
  const { hiddenTools, setToolVisible, storageUnavailable } = useToolVisibility()
  const focusNextHint = useRef(false)
  const workingToggleRef = useRef<HTMLButtonElement>(null)
  const updateTour = (remaining: HintId[]) => {
    setPendingHints(remaining)
    try { localStorage.setItem(WORKSPACE_TOUR_STORAGE_KEY, JSON.stringify(remaining)) } catch { /* Keep progress for this visit. */ }
  }
  const dismissTour = (element: HTMLDivElement) => {
    if (element.contains(document.activeElement)) {
      const target = element.closest('.working-sidebar') ? workingToggleRef.current
        : element.closest('.workspace-navigation')?.querySelector<HTMLElement>('[data-workspace-menu-trigger]')
          ?? element.parentElement?.querySelector<HTMLElement>(':scope > button, .workspace-dock-heading button')
      target?.focus({ preventScroll: true })
    }
    updateTour([])
  }
  const workingContentRef = useRef<HTMLDivElement>(null)
  const workingHeightRef = useRef<number | null>(null)
  const workingAnimationRef = useRef<Animation | null>(null)
  const taskListRef = useRef<TaskListRef>(null)
  const rank = getRank(user?.experience ?? 0)
  const [openPanels, setOpenPanels] = useState<PanelId[]>([])
  const [panelOrder, setPanelOrder] = useState<PanelId[]>([])
  const bringToFront = (id: PanelId) => setPanelOrder((current) => [...current.filter((panel) => panel !== id), id])
  const [track, setTrack] = useState<PlayingTrack | null>(null)
  const musicClosed = !openPanels.includes('music')
  const restoreMusic = () => {
    setOpenPanels(current => current.includes('music') ? current : [...current, 'music'])
    bringToFront('music')
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('#workspace-music .workspace-window-handle')?.focus({ preventScroll: true }))
  }
  const showUnderTimer = !themed && isHome && !minimalTimerEnabled && mode !== 'daily-flow'
  const miniVideo = musicClosed && track?.provider === 'YouTube'
  const nowPlaying = musicClosed && track && (showUnderTimer || !miniVideo) && (
    <button type="button" className={musicStyles.indicator} data-floating={!showUnderTimer || undefined}
      aria-controls="workspace-music" aria-haspopup="dialog" onClick={restoreMusic}
      title={[track.provider, track.title].filter(Boolean).join(' · ')} data-no-translate>
      <Music2 size={15} aria-hidden="true" />
      <span>{track.title || track.provider}</span>
      {track.title && <small>{track.provider}</small>}
    </button>
  )
  const closePanel = (id: PanelId) => {
    if (document.getElementById(`workspace-${id}`)?.contains(document.activeElement)) {
      const mobile = !horizontalDock && window.matchMedia('(max-width: 719px)').matches
      if (mobile || !toolPanel.visible || hiddenTools.includes(id)) {
        const selector = mobile || !toolPanel.visible ? '[data-workspace-menu-trigger]' : '.workspace-dock-heading button'
        document.querySelector<HTMLButtonElement>(selector)?.focus({ preventScroll: true })
      }
    }
    setOpenPanels((current) => current.filter((panel) => panel !== id))
  }
  const panels = [
    { id: 'chat', title: copy.chat, icon: workspaceToolIcons.chat },
    { id: 'history', title: copy.history, icon: workspaceToolIcons.history },
    { id: 'tasks', title: copy.tasks, icon: workspaceToolIcons.tasks },
    { id: 'notes', title: notesCopy[language].title, icon: workspaceToolIcons.notes },
    { id: 'calendar', title: calendarCopy[language].title, icon: workspaceToolIcons.calendar },
    { id: 'habits', title: habitsCopy[language].title, icon: workspaceToolIcons.habits },
    { id: 'goal', title: dailyGoalCopy[language].title, icon: workspaceToolIcons.goal },
    { id: 'stats', title: copy.toolLabels.stats, icon: workspaceToolIcons.stats },
    { id: 'progress', title: t.todayContribution.yourProgress, icon: workspaceToolIcons.progress },
    { id: 'sounds', title: ambientSoundsCopy[language].title, icon: workspaceToolIcons.sounds },
    { id: 'music', title: language === 'es' ? 'Música' : 'Music', icon: workspaceToolIcons.music },
    { id: 'about', title: copy.aboutTimer, icon: workspaceToolIcons.about },
  ] as const

  useEffect(() => {
    const url = new URL(window.location.href)
    if (isHome) {
      const requested = url.searchParams.get('scene')
      if (isTimerScene(requested)) {
        useTimerScene.getState().select(requested)
        setMode('timer')
        url.searchParams.delete('scene')
        window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
      } else {
        useTimerScene.setState({ scene: savedScene() })
      }
    }
    if (isHome && url.searchParams.get('mode') === 'daily-flow') {
      setMode('daily-flow')
      url.searchParams.delete('mode')
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
    }
    try {
      const stored = localStorage.getItem(OPEN_PANELS_STORAGE_KEY)
      const previous = stored ?? localStorage.getItem('pomo:windows:open:v1')
      // First visits start with all tool windows closed; restore saved preferences.
      const saved: unknown = previous === null ? [] : JSON.parse(previous)
      if (Array.isArray(saved)) {
        const restored = Array.from(new Set(saved.filter(isPanelId)))
        setOpenPanels(restored)
        setPanelOrder(restored)
      }
    } catch {
      // Invalid or unavailable storage must not prevent using the windows.
    }
    try {
      setWorkingCollapsed(localStorage.getItem(WORKING_COLLAPSED_STORAGE_KEY) === 'true')
    } catch {
      // The rail stays open when storage is unavailable.
    }
    if (isHome && !hasStartedTimerBefore(useAuthStore.getState().user?.id)) {
      setPendingHints(readPendingHints())
    }
    setMounted(true)
  }, [isHome, setMode])

  useEffect(() => {
    // Wait for restoration so the initial empty state cannot overwrite saved windows.
    if (!mounted) return
    try {
      // Help only opens on request, never automatically on the next visit.
      localStorage.setItem(OPEN_PANELS_STORAGE_KEY, JSON.stringify(openPanels.filter((id) => id !== 'about')))
    } catch {
      // Keep window state in memory when browser storage is unavailable.
    }
  }, [mounted, openPanels])

  const toggleWorking = () => {
    if (window.matchMedia('(max-width: 719px)').matches) {
      workingHeightRef.current = workingContentRef.current?.getBoundingClientRect().height ?? null
      workingAnimationRef.current?.cancel()
    }
    const next = !workingCollapsed
    setWorkingCollapsed(next)
    try {
      localStorage.setItem(WORKING_COLLAPSED_STORAGE_KEY, String(next))
    } catch {
      // Keep the choice in memory when storage is unavailable.
    }
  }

  useLayoutEffect(() => {
    const content = workingContentRef.current
    const previousHeight = workingHeightRef.current
    workingHeightRef.current = null
    if (!content || previousHeight === null ||
      !window.matchMedia('(max-width: 719px)').matches ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const nextHeight = content.getBoundingClientRect().height
    const animation = content.animate([
      { height: `${previousHeight}px`, overflow: 'hidden' },
      { height: `${nextHeight}px`, overflow: 'hidden' },
    ], { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })
    workingAnimationRef.current = animation
    return () => {
      animation.cancel()
      workingAnimationRef.current = null
    }
  }, [workingCollapsed])

  useEffect(() => {
    // Обработка OAuth callback токена
    if (isHome && typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const authToken = params.get('auth_token')
      const authError = params.get('auth_error')

      if (authToken) {
        const guestId = sessionStorage.getItem('google_auth_anonymous_id')
        sessionStorage.removeItem('google_auth_anonymous_id')
        const convertedId = params.get('guest_converted') === '1' ? guestId : null
        if (convertedId && localStorage.getItem('anonymous_user_id') === convertedId) {
          localStorage.removeItem('anonymous_user_id')
        }
        useAuthStore.setState({ convertedAnonymousId: convertedId })
        localStorage.setItem('token', authToken)
        
        // Очищаем URL от параметров
        window.history.replaceState({}, '', '/')
        
        // Перепроверяем авторизацию
        void checkAuth().then(() => {
          const raw = sessionStorage.getItem('pomo:extensionAuthReturn')
          if (!raw) return
          sessionStorage.removeItem('pomo:extensionAuthReturn')
          try {
            const saved = JSON.parse(raw)
            const destination = new URL(saved.path, window.location.origin)
            if (useAuthStore.getState().isAuthenticated && destination.origin === window.location.origin && destination.pathname === '/extension/authorize' && Date.now() - saved.createdAt < 10 * 60000) window.location.replace(destination.pathname + destination.search)
          } catch { /* An invalid return address never interrupts sign-in. */ }
        })
      } else if (authError) {
        console.error('Auth error:', authError)
        // Очищаем URL от параметров
        window.history.replaceState({}, '', '/')
      }
    }
  }, [checkAuth, isHome])

  useEffect(() => {
    if (!isHome) return
    const url = new URL(window.location.href)
    const ref = url.searchParams.get('ref')

    if (ref) {
      localStorage.setItem('referral_code', ref)
      void fetch('/api/referrals/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: ref }),
      })
      url.searchParams.delete('ref')
      window.history.replaceState({}, '', url.pathname + url.search)
    }
  }, [isHome])

  useEffect(() => {
    // Request notification permission
    if (isHome && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission()
    }
  }, [isHome])

  useEffect(() => {
    const openProjects = (event?: Event) => {
      event?.preventDefault()
      setOpenPanels(current => current.includes('tasks') ? current : [...current, 'tasks'])
      setPanelOrder(current => [...current.filter(panel => panel !== 'tasks'), 'tasks'])
      requestAnimationFrame(() => {
        document.querySelector<HTMLButtonElement>('#workspace-tasks .workspace-window-handle')?.focus({ preventScroll: true })
      })
    }
    window.addEventListener('pomo:open-projects', openProjects)
    const url = new URL(window.location.href)
    if (url.searchParams.get('panel') === 'tasks') {
      openProjects()
      url.searchParams.delete('panel')
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
    }
    return () => window.removeEventListener('pomo:open-projects', openProjects)
  }, [])

  useEffect(() => {
    // Регистрация Service Worker для фонового таймера
    if (isHome) registerServiceWorker()
  }, [isHome])

  const handleSessionComplete = async () => {
    // Обновляем список задач после завершения сессии
    if (taskListRef.current) {
      await taskListRef.current.refreshTasks()
    }
  }

  const workspaceLoading = !mounted || isLoading
  const drawer = useDrawer()
  const friends = useFocusFriends(isHome && !workspaceLoading, drawer)
  const group = useHomeGroup({ enabled: isHome && !workspaceLoading, busy: !!friends.stage, quiet: offline, floating: themed })
  const roomTimer = friends.stage ? undefined : group.timer
  const shared = !!(friends.stage || roomTimer)
  const groupRoom = friends.stage ? undefined : group.room

  const showGuestHints = !shared && !workspaceLoading && (!isAuthenticated || user?.isAnonymous) && !hasStartedTimer

  const visibleHints = pendingHints.filter(step => (step !== 'working' || (!offline && !themed)) && (step !== 'tools' || toolPanel.visible) &&
    // On phones, the hints below the menu would cover the call to check in.
    (step === 'working' || !mobileTools || !group.calling))
  const activeHint = showGuestHints ? visibleHints[0] : undefined

  useEffect(() => {
    if (!toolPanel.visible && toolSettingsAnchor) {
      setToolSettingsAnchor(null)
      document.querySelector<HTMLButtonElement>('[data-workspace-menu-trigger]')?.focus({ preventScroll: true })
    }
  }, [toolPanel.visible, toolSettingsAnchor])

  useEffect(() => {
    const media = window.matchMedia('(max-width: 719px)')
    const sync = () => setMobileTools(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])

  useLayoutEffect(() => {
    if (!isHome || !statsInCorner || workspaceLoading || !toolPanel.visible || toolPanel.position !== 'left') return
    const dock = document.querySelector<HTMLElement>('.workspace-dock[data-position="left"]')
    const page = dock?.closest<HTMLElement>('.workspace-page')
    if (!dock || !page) return

    const placeStats = () => {
      const bounds = dock.getBoundingClientRect()
      // Allow for the two-line session result and a small gap below the dock.
      if (bounds.bottom > window.innerHeight - 56) {
        page.style.setProperty('--stats-dock-offset', `${bounds.right + 6}px`)
      } else {
        page.style.removeProperty('--stats-dock-offset')
      }
    }
    placeStats()
    const observer = new ResizeObserver(placeStats)
    observer.observe(dock)
    window.addEventListener('resize', placeStats)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', placeStats)
      page.style.removeProperty('--stats-dock-offset')
    }
  }, [isHome, statsInCorner, workspaceLoading, toolPanel.visible, toolPanel.position])

  useLayoutEffect(() => {
    if (!toolSettingsAnchor || !horizontalDock) return
    const dock = document.querySelector<HTMLElement>('.workspace-dock')
    const page = dock?.closest<HTMLElement>('.workspace-page')
    if (!dock || !page) return
    const place = () => {
      const rect = dock.getBoundingClientRect()
      const gap = 8
      const edge = toolPanel.position === 'top' ? rect.bottom : window.innerHeight - rect.top
      page.style.setProperty('--tools-dialog-edge', `${edge + gap}px`)
      page.style.setProperty('--tools-dialog-left', `${rect.left}px`)
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(dock)
    window.addEventListener('resize', place)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
      page.style.removeProperty('--tools-dialog-edge')
      page.style.removeProperty('--tools-dialog-left')
    }
  }, [toolSettingsAnchor, horizontalDock, toolPanel.position])

  useLayoutEffect(() => {
    if (!focusNextHint.current) return
    focusNextHint.current = false
    if (activeHint) document.querySelector<HTMLElement>(`.workspace-hint[data-hint="${activeHint}"]`)?.focus()
  }, [activeHint])

  const remainingAfterHint = activeHint ? visibleHints.slice(1) : []
  const advanceTour = remainingAfterHint.length ? () => {
    focusNextHint.current = true
    updateTour(remainingAfterHint)
  } : undefined

  const renderToolsHint = (closeMenu?: () => void) => (
    <WorkspaceHint variant="tools" icon={Wrench} title={copy.toolsHintTitle}
      description={toolsInMenu && !closeMenu ? copy.mobileToolsHint : copy.toolsHint}
      onNext={advanceTour && (() => {
        closeMenu?.()
        advanceTour()
      })} onDismiss={dismissTour} />
  )

  const availablePanels = panels.filter(({ id }) => id !== 'history' && id !== 'calendar' && (id !== 'about' || !isAuthenticated))
  const toolOptions = availablePanels.map(({ id, icon }) => ({ id, icon, label: copy.toolLabels[id] }))
  const settingsOptions = minimalTimerEnabled
    ? [{ id: 'timer', icon: workspaceToolIcons.timer, label: t.nav.timer }, ...toolOptions]
    : toolOptions
  const renderPanelButtons = (closeMenu?: () => void) => <>
    {closeMenu && toolsInMenu && activeHint === 'tools' && renderToolsHint(closeMenu)}
    {closeMenu && <button type="button" className="workspace-mobile-customize" aria-haspopup="dialog"
      onClick={() => {
        closeMenu()
        document.querySelector<HTMLButtonElement>('[data-workspace-menu-trigger]')?.focus({ preventScroll: true })
        setToolSettingsAnchor(toolPanel.position)
      }}>
      <SlidersHorizontal size={17} aria-hidden="true" />
      {copy.customizeTools}
    </button>}
    {minimalTimerEnabled && !shared && !hiddenTools.includes('timer') && <button type="button" aria-label={t.nav.timer}
      aria-haspopup="dialog" aria-controls="workspace-minimal-timer" aria-expanded={minimalTimerVisible}
      onClick={() => {
        setMinimalTimerVisible(!minimalTimerVisible)
        closeMenu?.()
        requestAnimationFrame(() => {
          const target = minimalTimerVisible
            ? closeMenu ? document.querySelector<HTMLButtonElement>('[data-workspace-menu-trigger]') : null
            : document.querySelector<HTMLButtonElement>('#workspace-minimal-timer .workspace-window-handle')
          target?.focus({ preventScroll: true })
        })
      }}>
      <Timer size={19} aria-hidden="true" />
      <span className={closeMenu ? undefined : 'workspace-dock-label'}>{t.nav.timer}</span>
    </button>}
    {availablePanels.filter(({ id }) => !hiddenTools.includes(id)).map(({ id, title, icon: Icon }) => (
    <button
      key={id}
      type="button"
      aria-label={id === 'sounds' && ambientMixer.activeCount > 0 ? `${title}: ${ambientMixer.activeCount} ${ambientSoundsCopy[language].active}` : id === 'progress' ? `${title}: ${t.todayContribution.ranks[rank.id]}` : title}
      aria-haspopup="dialog"
      aria-controls={`workspace-${id}`}
      aria-expanded={openPanels.includes(id)}
      onClick={() => {
        if (openPanels.includes(id)) closePanel(id)
        else {
          setOpenPanels((current) => [...current, id])
          bringToFront(id)
        }
        if (closeMenu) {
          closeMenu()
          const wasOpen = openPanels.includes(id)
          requestAnimationFrame(() => {
            const target = wasOpen
              ? document.querySelector<HTMLButtonElement>('[data-workspace-menu-trigger]')
              : document.querySelector<HTMLButtonElement>(`#workspace-${id} .workspace-window-handle`)
            target?.focus({ preventScroll: true })
          })
        }
      }}
    >
      <Icon size={19} aria-hidden="true" />
      {id === 'sounds' && ambientMixer.activeCount > 0 && <span className="focus-sounds-badge" aria-hidden="true">{ambientMixer.activeCount}</span>}
      <span className={closeMenu ? undefined : 'workspace-dock-label'}>
        {closeMenu ? title : copy.toolLabels[id]}
      </span>
    </button>
  ))}
  </>

  return (
    <div className={isHome ? 'workspace-page garden-page' : 'workspace-page tool-page-workspace'} aria-busy={workspaceLoading && isHome} data-tool-position={toolPanel.visible ? toolPanel.position : undefined} data-tool-settings-anchor={toolSettingsAnchor ? toolPanel.position : undefined}>
      {isHome && !themed && <ResetWrappedNotificationButton />}
      {workspaceLoading && isHome ? (
        <SiteLoader />
      ) : (
        <>
          <Navbar compact workspaceActions={toolPanel.visible && !horizontalDock ? renderPanelButtons : undefined} navigationHint={
            activeHint === 'account' ? (
              <WorkspaceHint variant="account" icon={UserPlus} title={copy.accountHintTitle} description={copy.accountHint}
                onTitleClick={() => {
                  updateTour([])
                  window.dispatchEvent(new Event('pomo:open-registration'))
                }}
                onDismiss={dismissTour} />
            ) : activeHint === 'tools' && toolsInMenu ? renderToolsHint() : undefined
          } />
          {!showUnderTimer && nowPlaying}
          {themed ? <HomeTimerScene scene={scene} mixer={ambientMixer} sharedFocus={friends.stage} roomTimer={roomTimer}
            idleTitle={language === 'es' ? ES_HOME_TITLE : HOME_TITLE} onSessionComplete={handleSessionComplete} />
            : children ?? <div className="focus-page-layout" data-offline={offline && !groupRoom}>
            <section id="workspace-timer" className="focus-station" aria-label={t.nav.timer}>
              {group.door}
              {mode === 'daily-flow'
                ? <DailyFlow sharedFocus={friends.stage} roomTimer={roomTimer} onExit={() => setMode('timer')} onSessionComplete={handleSessionComplete} />
                : <PomodoroTimer sharedFocus={friends.stage} roomTimer={roomTimer} showRoomSwitch={false} idleTitle={language === 'es' ? ES_HOME_TITLE : HOME_TITLE} onSessionComplete={handleSessionComplete} />}
              {showUnderTimer && nowPlaying}
            </section>
            {(!offline || groupRoom) && <aside id="workspace-working" className="working-sidebar" data-collapsed={workingCollapsed} aria-label={groupRoom?.label ?? t.activeSessions.title}>
              {!groupRoom && <RoomSwitch />}
              <ChristmasPanelGarland />

              <div className="working-sidebar-header">
                <button
                  ref={workingToggleRef}
                  type="button"
                  className="working-sidebar-toggle"
                  aria-expanded={!workingCollapsed}
                  aria-controls="workspace-working-content"
                  aria-label={workingCollapsed ? copy.expandWorking : copy.collapseWorking}
                  title={workingCollapsed ? copy.expandWorking : copy.collapseWorking}
                  onClick={toggleWorking}
                  data-no-translate
                >
                  <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </div>
              <div ref={workingContentRef} id="workspace-working-content" className="working-sidebar-content">
                {groupRoom ? groupRoom.people(workingCollapsed) : <ActiveSessions variant="page" detailsVisible={!workingCollapsed} />}
                {/* {!workingCollapsed && <a href={BODY_DOUBLING_VIDEO_PATH} className="working-video-link" data-no-translate>
                  <Video size={16} strokeWidth={1.5} aria-hidden="true" />
                  {copy.openVideoRoom}
                </a>} */}
                {!workingCollapsed && !groupRoom && <LatestChatPreview onOpen={() => {
                  setOpenPanels(current => current.includes('chat') ? current : [...current, 'chat'])
                  bringToFront('chat')
                  requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('#workspace-chat .workspace-window-handle')?.focus())
                }} />}
              </div>
              {activeHint === 'working' && (
                <WorkspaceHint variant="working" icon={UsersRound} title={copy.workingTogetherTitle} description={copy.workingTogetherHint}
                  onNext={advanceTour} onDismiss={dismissTour} />
              )}
            </aside>}
            {/* <PocketGarden /> */}
          </div>}

          {themed && group.door}
          {themed && <SceneCoworking scene={scene} sharedFocus={shared} groupRoom={groupRoom} />}
          {isHome && <TogetherDrawer drawer={drawer} friends={friends.section}
            groups={{ ...group.tab, panel: <GroupsPanel onEnter={id => {
              group.enter(id)
              drawer.close('groups')
            }} /> }} />}
          {friends.toast}
          {toolPanel.visible && <div className="workspace-dock-anchor">
            <div className="workspace-dock" data-position={toolPanel.position} data-no-translate>
              <div className="workspace-dock-heading">
                <ChristmasPanelGarland />
                <button type="button" aria-label={copy.customizeTools} title={copy.customizeTools} aria-haspopup="dialog"
                  onClick={event => {
                    event.currentTarget.focus({ preventScroll: true })
                    setToolSettingsAnchor(toolPanel.position)
                  }}>
                  {copy.toolsHeading}
                  <SlidersHorizontal size={12} aria-hidden="true" />
                </button>
              </div>
              {!horizontalDock && !toolsInMenu && activeHint === 'tools' && renderToolsHint()}
              {renderPanelButtons()}
            </div>
            {horizontalDock && activeHint === 'tools' && renderToolsHint()}
          </div>}
          <CommunityDialog open={toolSettingsAnchor !== null && toolPanel.visible} variant="tool-visibility" title={copy.customizeTools}
            dismissOnBackdrop onClose={() => {
              setToolSettingsAnchor(null)
              if (toolsInMenu) requestAnimationFrame(() => {
                document.querySelector<HTMLButtonElement>('[data-workspace-menu-trigger]')?.focus({ preventScroll: true })
              })
            }}>
            {isHome && <ToolPanelPositionPicker value={toolPanel.position} onChange={toolPanel.setPosition} />}
            {settingsOptions.map(({ id, label, icon: Icon }) => (
              <label className="tool-visibility-row" key={id}>
                <Icon size={17} strokeWidth={1.7} aria-hidden="true" />
                <span>{label}</span>
                <input type="checkbox" role="switch" checked={!hiddenTools.includes(id)}
                  onChange={event => setToolVisible(id, event.target.checked)} />
              </label>
            ))}
            <div className="tool-visibility-footer">
              <button type="button" aria-describedby="restore-tools-help" disabled={toolPanel.visibilityBusy} onClick={() => toolPanel.setVisible(false)}>
                <EyeOff size={16} aria-hidden="true" />{copy.hideToolsPanel}
              </button>
              <p id="restore-tools-help">{copy.restoreToolsPanel}</p>
            </div>
            {(storageUnavailable || toolPanel.storageUnavailable) && <p className="tool-visibility-status" role="status">{copy.preferencesStorageUnavailable}</p>}
          </CommunityDialog>
        </>
      )}
      {/* Keep help in the initial HTML regardless of authentication; only its trigger is guest-only.
          Mount data panels on their first opening.
          Retain visited bodies so closing a window preserves drafts. */}
      {panels.map(({ id, title }) => workspaceLoading && id !== 'about' ? null : (
        <WorkspaceWindow key={id} id={`workspace-${id}`} tool={id} title={title} open={openPanels.includes(id) && (id !== 'about' || !isAuthenticated)} layer={Math.max(0, panelOrder.indexOf(id))} onActivate={() => bringToFront(id)} onClose={() => closePanel(id)}
          minimized={id === 'music' && miniVideo ? { restore: restoreMusic, label: track.title || 'YouTube' } : undefined}
          headerAction={id === 'tasks' ? (
            <Link href="/projects" prefetch={false} className="workspace-window-header-link">
              <span>{language === 'es' ? 'Gestionar proyectos' : 'Manage projects'}</span>
              <ChevronRight size={14} aria-hidden="true" />
            </Link>
          ) : undefined}>
          {id === 'stats' && openPanels.includes(id) && <WorkspaceStats />}
          {id !== 'stats' && (id === 'about' || openPanels.includes(id) || panelOrder.includes(id)) && (id === 'notes' ? <WorkspaceNotes key={user?.id ?? 'guest'} owner={user?.id ?? 'guest'} /> : id === 'calendar' ? <WorkspaceCalendar key={user?.id ?? 'guest'} owner={user?.id ?? 'guest'} isVisible={openPanels.includes(id)} /> : id === 'goal' ? <DailyGoal isVisible={openPanels.includes(id)} /> : id === 'music' ? <FocusMusicPlayer onTrack={setTrack} /> : id === 'sounds' ? <FocusSounds mixer={ambientMixer} /> : id === 'about' ? overview : id === 'habits' ? <Habits compact isVisible={openPanels.includes(id)} /> : id === 'tasks' ? <TaskList ref={taskListRef} isVisible={openPanels.includes(id)} /> : id === 'chat' ? <Chat isVisible={openPanels.includes('chat')} /> : id === 'progress' ? <TodayContribution isVisible={openPanels.includes(id)} /> : <WorkHistory isVisible={openPanels.includes(id)} />)}
        </WorkspaceWindow>
      ))}
    </div>
  )
}
