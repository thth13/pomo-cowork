'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { BarChart3, ChevronDown, ListChecks, UsersRound, X } from 'lucide-react'
import { isTaskSelectionLocked } from '@/lib/taskSelection'
import type { TaskOption } from '@/types/task'
import { useConnectionStore } from '@/store/useConnectionStore'
import { useAuthStore, premiumProfile } from '@/store/useAuthStore'
import { useRoomStore } from '@/store/useRoomStore'
import { useTimerScene } from '@/store/useTimerScene'
import { useTimerStore } from '@/store/useTimerStore'
import { useFocusPreferencesStore } from '@/store/useFocusPreferencesStore'
import { hasActiveProAccess } from '@/lib/proAccess'
import { useHomeTimerScene } from '@/hooks/useHomeTimerScene'
import { useI18n } from './I18nProvider'
import TimerStats from './TimerStats'
import RoomSwitch from './RoomSwitch'
import styles from './SceneTools.module.css'

const Stats = dynamic(() => import('./WorkspaceStats'))
const Tasks = dynamic(() => import('./ProjectList'))
const People = dynamic(() => import('./ActiveSessions'))
const Auth = dynamic(() => import('./AuthModal'))
const Paywall = dynamic(() => import('./PaywallModal').then(module => module.PaywallModal))

type Panel = 'people' | 'tasks' | 'stats'

function SubjectStats({ pro, upgrade }: { pro: boolean; upgrade: () => void }) {
  const subjects = useTimerScene(state => state.subjects).filter(item => item.sessions > 0)
  const minutes = subjects.reduce((total, item) => total + item.minutes, 0)
  if (!minutes) return pro ? null : <button type="button" onClick={upgrade} className="btn-secondary">Advanced statistics · Pro</button>
  return <section className={styles.subjects}>
    <strong>Sunset · {minutes} min this visit</strong>
    {pro ? subjects.sort((a, b) => b.minutes - a.minutes).map(item => (
      <div key={item.name}>
        <div><span>{item.name}</span><span>{Math.round(item.minutes / minutes * 100)}%</span></div>
        <progress max={minutes} value={item.minutes} aria-label={item.name} />
        <small>{item.minutes} min · {Math.round(item.minutes / item.sessions)} min per session</small>
      </div>
    )) : <button type="button" onClick={upgrade} className="btn-secondary">Time split and averages by subject · Pro</button>}
  </section>
}

export default function SceneTools({ sunset = false, subject, nextStudy, toggleTracker, tracking }: {
  sunset?: boolean
  subject?: React.ReactNode
  nextStudy?: boolean
  toggleTracker?: () => void
  tracking?: boolean
}) {
  const { language } = useI18n()
  const es = language === 'es'
  const homeScene = useHomeTimerScene()
  const [panel, setPanel] = useState<Panel | null>(null)
  const [modal, setModal] = useState<'auth' | 'pro' | null>(null)
  const connected = useConnectionStore(s => s.isConnected)
  const count = useConnectionStore(s => s.totalOnlineCount)
  const offline = useFocusPreferencesStore(s => s.offline)
  const sync = useFocusPreferencesStore(s => s.syncStatus)
  const session = useTimerStore(s => s.currentSession)
  const active = Boolean(session)
  const taskLocked = isTaskSelectionLocked(session)
  const upgrade = () => { setPanel(null); setModal('pro') }
  const room = useRoomStore(s => s.currentRoomId ? s.currentRoomName : null)
  const guest = useAuthStore(s => !s.isAuthenticated || Boolean(s.user?.isAnonymous))
  const pro = useAuthStore(s => hasActiveProAccess(premiumProfile(s)))
  const selected = useTimerStore(s => s.selectedTask)
  const sessionTask = session?.taskRecordId || session?.workProjectId ? session.task : undefined
  const task = sunset && taskLocked ? sessionTask : selected?.title
  const isProject = taskLocked ? session?.workProjectId && !session.taskRecordId : selected && !selected.parentId
  const taskLabel = nextStudy
    ? (isProject ? (es ? 'Próximo proyecto' : 'Next project') : (es ? 'Próxima tarea' : 'Next task'))
    : (isProject ? (es ? 'Proyecto' : 'Project') : (es ? 'Tarea' : 'Task'))
  const emptyTask = taskLocked ? (es ? 'Sin tarea' : 'No task') : (es ? 'Elegir tarea' : 'Choose a task')
  const popup = useRef<HTMLElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const labels = { people: 'Coworking', tasks: es ? 'Tareas' : 'Tasks', stats: es ? 'Estadísticas' : 'Statistics' }
  const presence = offline ? 'Offline' : connected ? `${count} ${es ? 'en línea' : 'online'}` : labels.people
  const toggle = (next: Panel) => setPanel(current => current === next ? null : next)
  const closePanel = () => {
    bar.current?.querySelector<HTMLButtonElement>('[aria-expanded=true]')?.focus()
    setPanel(null)
  }
  const pickTask = (option: TaskOption | null) => {
    const store = useTimerStore.getState()
    if (isTaskSelectionLocked(store.currentSession)) return
    store.setSelectedTask(option)
    closePanel()
  }

  useEffect(() => {
    if (!panel) return
    const trigger = bar.current?.querySelector<HTMLButtonElement>('[aria-expanded=true]')
    popup.current?.focus({ preventScroll: true })
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
        setPanel(null)
        trigger?.focus()
      }
    }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [panel])

  return <div className={sunset ? 'sunset-tools' : styles.bar} data-scene-tools={!sunset || undefined} ref={bar}>
    {sunset && <div className="sunset-details" role="group" aria-label={nextStudy ? 'Next study session' : 'Session details'}>
      <button type="button" className="sunset-detail sunset-task" aria-expanded={panel === 'tasks'}
        title={task || labels.tasks} onClick={() => toggle('tasks')}>
        <ListChecks size={16} aria-hidden="true" />
        <span>{taskLabel}</span>
        <strong dir="auto" data-i18n-ignore>{task || emptyTask}</strong>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {subject}
      <span className="sunset-task-summary">{taskLabel} · <bdi>{task || (es ? 'Sin tarea' : 'No task')}</bdi></span>
    </div>}
    {!homeScene && <button type="button" title={labels.people} aria-expanded={panel === 'people'} onClick={() => toggle('people')}>
      <UsersRound size={16} />{room && !offline ? room : presence}
    </button>}
    {!sunset && <button type="button" aria-label={labels.tasks} title={task || labels.tasks} aria-expanded={panel === 'tasks'} onClick={() => toggle('tasks')}>
      <ListChecks size={16} /><span>{task || labels.tasks}</span>
    </button>}
    <button type="button" aria-label={labels.stats} title={labels.stats} aria-expanded={panel === 'stats'} onClick={() => toggle('stats')}>
      <BarChart3 size={16} /><span>{labels.stats}</span>
    </button>
    {panel && createPortal(<aside className={styles.panel} data-scene-panel={panel} data-study-picker={sunset && panel === 'tasks' || undefined} aria-label={labels[panel]} ref={popup} tabIndex={-1}>
      <header><strong>{labels[panel]}</strong>
        <button type="button" aria-label={es ? 'Cerrar' : 'Close'} onClick={closePanel}><X size={18} /></button>
      </header>
      {panel === 'people' && <>
        <label className={styles.visibility}>
          <input type="checkbox" checked={offline} disabled={sync === 'loading' || sync === 'saving'}
            onChange={event => void useFocusPreferencesStore.getState().update({ offline: event.target.checked })} />
          {es ? 'Ocultar mi sesión en la sala' : 'Hide my session from coworkers'}
        </label>
        {sync === 'error' && <button type="button" onClick={() => void useFocusPreferencesStore.getState().retry()}>{es ? 'Reintentar' : 'Retry saving'}</button>}
        {!offline && <>
          <RoomSwitch />
          <p>{es ? 'Tu sesión es visible en la sala. Tus notas son privadas.' : 'Your session is visible in the room. Your study notes stay private.'}</p>
          {connected ? <People variant="page" /> : <p role="status">{es ? 'Conectando…' : 'Connecting…'}</p>}
        </>}
        <Link href="/rooms">{es ? 'Explorar salas' : 'Explore rooms'} ↗</Link>
      </>}
      {panel === 'tasks' && <>
        {sunset && <p>{taskLocked
          ? (es ? 'Termina la sesión para cambiar de tarea.' : 'End this session to change tasks.')
          : (es ? 'Elige a qué tarea o proyecto dedicarás el tiempo. También puedes empezar sin tarea.' : 'Select a task or project to track time against. You can also start without one.')}</p>}
        {task && (sunset ? !taskLocked : !active) && <button type="button" className="btn-secondary" onClick={() => sunset ? pickTask(null) : useTimerStore.getState().setSelectedTask(null)}>
          {es ? 'Quitar selección' : 'Clear selection'} · {task}
        </button>}
        <Tasks onPick={sunset ? pickTask : undefined} showSelectionButtons={!sunset || !taskLocked} />
      </>}
      {panel === 'stats' && <>
        {!homeScene && <TimerStats inline paused={false} />}
        {sunset && <SubjectStats pro={pro} upgrade={upgrade} />}
        {toggleTracker && <button type="button" className="btn-secondary" disabled={active} onClick={() => {
          if (!pro && !tracking) return upgrade()
          setPanel(null)
          toggleTracker()
        }}>{tracking ? 'Pomodoro' : pro ? 'Time Tracker' : 'Time Tracker · Pro'}</button>}
        {!guest && <Stats />}
      </>}
      {panel === 'stats' && guest && <button type="button" className="btn-primary" onClick={() => { setPanel(null); setModal('auth') }}>
        {es ? 'Guardar mi progreso gratis' : 'Save my progress for free'}
      </button>}
      {!pro && panel !== 'tasks' && !(sunset && panel === 'stats') && <button type="button" className="btn-secondary" onClick={upgrade}>
        {panel === 'stats' ? (es ? 'Estadísticas avanzadas' : 'Advanced statistics') : (es ? 'Salas privadas' : 'Private rooms')} · Pro
      </button>}
    </aside>, document.body)}
    {modal && createPortal(modal === 'auth'
      ? <Auth isOpen initialMode="register" onClose={() => setModal(null)} />
      : <Paywall onClose={() => setModal(null)} />, document.body)}
  </div>
}
