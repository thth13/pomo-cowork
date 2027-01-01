'use client'

import { useEffect, useRef, useState } from 'react'
import { BookOpen, Check, ChevronDown, Coffee, Droplet, Pause, PenLine, Play, RotateCcw, SlidersHorizontal, X } from 'lucide-react'
import { useLocalStudyTimer } from '@/hooks/useLocalStudyTimer'
import type { TimerActionsProps } from '../TimerControls'
import { useTimerStore } from '@/store/useTimerStore'
import { useTimerScene } from '@/store/useTimerScene'
import { SessionType } from '@/types'
import type { StudyScene } from '@/lib/timerScenes'
import SceneTools from '../SceneTools'
import { localTimerConfig, type LocalTimerVariant } from '@/lib/localTimerConfig'
import FocusStage from './FocusStage'
import StudySubjects from './StudySubjects'
import RainStage from './RainStage'
import styles from './LocalStudyTimer.module.css'
import type { TimerView } from '../TimerScreen'

function Scene({ variant }: { variant: Exclude<LocalTimerVariant, 'pastel' | 'rain'> }) {
  return <div className={styles.scene} aria-hidden="true">
    {variant === 'cozy' ? <svg viewBox="0 0 400 300" focusable="false">
      <path d="M40 246h320M70 245v-26h160v26M82 218v-20h150v20" fill="var(--local-soft)" stroke="currentColor" strokeWidth="2" />
      <path d="M160 120h120v73c0 53-120 53-120 0zM280 132h17c45 0 39 57-17 54" fill="var(--local-paper)" stroke="currentColor" strokeWidth="3" />
      <ellipse cx="220" cy="120" rx="60" ry="13" fill="var(--local-accent)" />
      <path d="M192 88c-24-22 25-26 0-51M225 88c-24-22 25-26 0-51M256 88c-24-22 25-26 0-51" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M316 245v-71m0 34c-29 0-36-20-29-26 20-3 29 10 29 26m0-12c25 0 33-21 27-27-20 0-27 12-27 27" fill="var(--local-accent)" stroke="currentColor" strokeWidth="2" />
    </svg>
      : variant === 'stopwatch' ? <div className={styles.bookmark}>take your time</div>
        : <svg viewBox="0 0 1000 300" preserveAspectRatio="xMidYMax slice" focusable="false">
          <circle cx="770" cy="100" r="65" fill="var(--local-sun)" />
          <path d="M0 260 240 70 450 240 650 160 850 270 1000 200V300H0Z" fill="var(--local-soft)" />
          <path d="M0 280Q250 190 480 270T1000 220V300H0Z" fill="var(--local-accent)" opacity=".35" />
          <path d="m203 100 37-30 36 29-25-6-12 12-14-14z" fill="var(--local-paper)" />
        </svg>}
  </div>
}

const validMinutes = (value: string) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 180
const stopwatchNote = <p className={styles.localNote}>Only on this page · No saved sessions · Reloading or leaving resets this timer</p>

type DurationProps = {
  presets: number[]
  focus: string
  rest: string
  locked: boolean
  setDuration: (value: string, kind: 'focus' | 'break') => void
}

function DurationFields({ presets, focus, rest, locked, setDuration }: DurationProps) {
  const valid = validMinutes(focus) && validMinutes(rest)
  return <div className={styles.settings}>
    <div className={styles.presets} role="group" aria-label="Study duration">{presets.map(value => <button key={value} type="button" aria-pressed={Number(focus) === value} disabled={locked} onClick={() => setDuration(String(value), 'focus')}>{value} min</button>)}</div>
    <div className={styles.fields}>
      <label>Study minutes<input type="number" inputMode="numeric" min="1" max="180" step="1" value={focus} disabled={locked} aria-invalid={!validMinutes(focus)} aria-describedby="local-duration-help" onChange={event => setDuration(event.target.value, 'focus')} /></label>
      <label>Break minutes<input type="number" inputMode="numeric" min="1" max="180" step="1" value={rest} disabled={locked} aria-invalid={!validMinutes(rest)} aria-describedby="local-duration-help" onChange={event => setDuration(event.target.value, 'break')} /></label>
    </div>
    <p id="local-duration-help" className={styles.help}>{!valid ? 'Enter whole minutes from 1 to 180 for both intervals.' : locked ? 'Reset the current interval to change its length.' : 'Choose your study and break lengths.'}</p>
  </div>
}

function TimerSettings({ scene, presets, focus, rest, locked, apply }: Omit<DurationProps, 'setDuration'> & {
  scene: 'sunset' | 'rain'
  apply: (focus: string, rest: string) => void
}) {
  const { name, caption } = localTimerConfig[scene === 'sunset' ? 'pastel' : 'rain']
  const dialog = useRef<HTMLDialogElement>(null)
  const [study, setStudy] = useState(focus)
  const [pause, setPause] = useState(rest)
  const valid = validMinutes(study) && validMinutes(pause)

  return <>
    <button type="button" className={`${scene}-icon`} aria-label="Timer settings" title="Timer settings" aria-haspopup="dialog" onClick={() => {
      setStudy(focus)
      setPause(rest)
      dialog.current?.showModal()
    }}>
      <SlidersHorizontal size={19} aria-hidden="true" />
    </button>
    <dialog className={`${scene}-settings`} ref={dialog} aria-labelledby={`${scene}-settings-heading`}>
      <form method="dialog" onSubmit={event => {
        if (!valid) { event.preventDefault(); return }
        if (locked) return
        apply(study, pause)
      }}>
        <div className={`${scene}-settings-heading`}>
          <div>
            <p className={styles.eyebrow}>{name}</p>
            <p id={`${scene}-settings-heading`}>Timer settings</p>
          </div>
          <button type="button" className={`${scene}-icon`} aria-label="Close settings" onClick={() => dialog.current?.close()}><X size={19} aria-hidden="true" /></button>
        </div>
        <DurationFields presets={presets} focus={study} rest={pause} locked={locked}
          setDuration={(value, kind) => kind === 'focus' ? setStudy(value) : setPause(value)} />
        <button type="submit" className={styles.primary} disabled={!valid}>{locked ? 'Done' : 'Apply'}</button>
        <p className={styles.localNote}>Sessions count toward workspace history. Study notes stay in this tab.</p>
        <p className={`${scene}-caption`}>{caption}</p>
      </form>
    </dialog>
  </>
}


function clockTime(seconds: number) {
  const hours = Math.floor(seconds / 3600)
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60]
  if (hours) parts.unshift(hours)
  return parts.map(value => String(value).padStart(2, '0')).join(':')
}

export default function LocalStudyTimer() {
  const config = localTimerConfig.stopwatch
  const timer = useLocalStudyTimer(0, true)
  const [rounds, setRounds] = useState(0)
  const running = timer.status === 'running'
  const paused = timer.status === 'paused'
  const finished = timer.status === 'finished'
  const reset = () => timer.reset(0)

  return <section id="focus-timer" className={`${styles.timer} ${styles.stopwatch}`} aria-labelledby="local-timer-heading" tabIndex={-1}>
    <Scene variant="stopwatch" />
    <aside className={styles.desk}>
      <p className={styles.eyebrow}>{config.name}</p>
      <h2 id="local-timer-heading">{config.caption}</h2>
      <label className={styles.intention}>{config.prompt}<input maxLength={120} placeholder={config.placeholder} /></label>
      <p className={styles.tip}>{config.tip}</p>
      <p className={styles.rounds}><Check size={15} />{rounds} study {rounds === 1 ? 'session' : 'sessions'} completed here</p>
    </aside>
    <div className={styles.instrument}>
      <p className={styles.phase}>Study stopwatch</p>
      <div className={`${styles.digits} ${timer.seconds >= 3600 ? styles.longDigits : ''}`} role="timer" aria-label="Elapsed study time">{clockTime(timer.seconds)}</div>
      <p className={styles.status} role="status">{finished ? 'Study session finished. Take a moment to reflect.' : paused ? 'Paused.' : 'Your time, at your pace.'}</p>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={finished ? reset : running ? timer.pause : timer.start}>
          {running ? <Pause size={17} /> : <Play size={17} />}
          {finished ? 'New session' : running ? 'Pause' : paused ? 'Resume' : 'Start studying'}
        </button>
        <button type="button" onClick={reset} disabled={timer.status === 'idle'}>Reset</button>
        {(running || paused) && <button type="button" onClick={() => { timer.finish(); setRounds(value => value + 1) }}>Finish</button>}
      </div>
      {stopwatchNote}
      <noscript>Enable JavaScript to use the timer controls.</noscript>
    </div>
  </section>
}

interface StudyClockProps {
  /** A group session: its time, with nothing to start, pause or set. */
  view?: TimerView
  sharedFocus?: React.ReactNode
  backdrop?: React.ReactNode
  variant: StudyScene
  actions: TimerActionsProps
  seconds: number
  progress: number
  type: SessionType
  changeMode: (type: SessionType) => void
  apply: (focus: number, rest: number) => void
  toggleTracker: () => void
  home: boolean
  hasSubject: boolean
}

export function StudyClock({ view, backdrop, sharedFocus, variant, actions, seconds: ownSeconds, progress: ownProgress, type: ownType, changeMode, apply, toggleTracker, home, hasSubject }: StudyClockProps) {
  const { seconds, progress: percent, type } = view ?? { seconds: ownSeconds, progress: ownProgress, type: ownType }
  const config = localTimerConfig[variant]
  const notes = useTimerScene(state => state.notes)
  const { currentSession, isRunning, isPaused, isStarting, isStopping, isPausing, isResuming } = actions
  const { workDuration, shortBreak, completedSessions: rounds } = useTimerStore()
  const tracking = type === SessionType.TIME_TRACKING
  const phase = type === SessionType.WORK || tracking ? 'focus' : 'break'
  const busy = isStarting || isStopping || isPausing || isResuming
  const locked = Boolean(currentSession) || busy
  const intention = notes[variant] ?? ''
  const setIntention = (goal: string) => useTimerScene.setState({ notes: { ...notes, [variant]: goal } })
  const [focus, setFocus] = useState(String(workDuration))
  const [rest, setRest] = useState(String(shortBreak))
  useEffect(() => {
    setFocus(String(workDuration))
    setRest(String(shortBreak))
  }, [workDuration, shortBreak])
  const valid = validMinutes(focus) && validMinutes(rest)
  const settings = { presets: config.presets, focus, rest, locked }
  const setDuration = (value: string, kind: 'focus' | 'break') => {
    if (kind === 'focus') setFocus(value)
    else setRest(value)
    const nextFocus = kind === 'focus' ? value : focus
    const nextRest = kind === 'break' ? value : rest
    if (validMinutes(nextFocus) && validMinutes(nextRest)) apply(Number(nextFocus), Number(nextRest))
  }
  const status = tracking ? 'Time tracker' : isPaused ? 'Paused.' : phase === 'break' ? 'Time for a break.' : isRunning ? 'One thing at a time.' : 'Your time, at your pace.'
  const goal = <input value={intention} maxLength={120} placeholder={config.placeholder} onChange={event => setIntention(event.target.value)} />
  const completed = <p className={styles.rounds}><Check size={15} aria-hidden="true" />{rounds} focus {rounds === 1 ? 'session' : 'sessions'} completed</p>
  const digits = <div className={`${styles.digits} ${seconds >= 3600 ? styles.longDigits : ''}`} role="timer" aria-label={tracking ? 'Elapsed time' : 'Time remaining'}>{clockTime(seconds)}</div>
  const progress = !tracking && <progress className={styles.progress} aria-label="Interval progress" max={100} value={percent} />
  const primary = <button type="button" className={styles.primary}
    disabled={busy || (!currentSession && !valid) || Boolean(currentSession && !isPaused && (!isRunning || currentSession.id.startsWith('temp_')))}
    onClick={currentSession ? isPaused ? actions.onResume : actions.onPause : actions.onStart}>
    {isRunning ? <Pause size={17} /> : <Play size={17} />}
    {isRunning ? 'Pause' : isPaused ? 'Resume' : tracking ? 'Start tracking' : phase === 'break' ? 'Start break' : 'Start studying'}
  </button>
  const reset = actions.onStop
  const modeSwitch = tracking ? <button type="button" disabled={locked} onClick={toggleTracker}>Pomodoro</button> : <>
    <button type="button" aria-pressed={phase === 'focus'} disabled={locked} onClick={() => changeMode(SessionType.WORK)}>
      <BookOpen size={17} aria-hidden="true" />Study
    </button>
    <button type="button" aria-pressed={phase === 'break'} disabled={locked} onClick={() => changeMode(SessionType.SHORT_BREAK)}>
      <Coffee size={17} aria-hidden="true" />Break
    </button>
  </>

  if (variant === 'pastel' || variant === 'rain') {
    const scene = variant === 'pastel' ? 'sunset' : 'rain'
    const clock = sharedFocus ?? <div className={`${scene}-clock`}>
      {view ? <p className={styles.roomStatus}>{view.status}</p> : <div className={`${scene}-modes`} role="group" aria-label="Timer mode">{modeSwitch}</div>}
      {digits}
      <div className={`${scene}-track`} data-idle={!locked && !view}>
        {progress}
        {!locked && !view && (scene === 'rain' ? <Droplet size={15} fill="currentColor" aria-hidden="true" /> : <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M10 0C11 7.5 12.5 9 20 10Q11 11 10 20Q9 11 0 10Q9 9 10 0" fill="currentColor" />
        </svg>)}
      </div>
      {view ? view.below : <><div className={`${scene}-actions`}>
        <button className={`${scene}-icon`} type="button" onClick={reset} disabled={!currentSession || busy} aria-label={tracking ? 'Stop' : 'Reset'} title={tracking ? 'Stop' : 'Reset'}>
          <RotateCcw size={19} aria-hidden="true" />
        </button>
        {primary}
        {tracking ? <span className={styles.phase}>Tracker</span> : <TimerSettings scene={scene} {...settings} apply={(study, pause) => apply(Number(study), Number(pause))} />}
      </div>
      {scene === 'rain' && <label className="rain-goal" title={config.tip}>
        <PenLine size={16} aria-hidden="true" />
        <span className={styles.srOnly}>{config.prompt}</span>
        {goal}
      </label>}
      {scene === 'rain' && <div className="rain-summary">
        <p role="status">{(phase === 'break' || isPaused) && status}</p>
        {rounds > 0 && completed}
      </div>}
      <SceneTools tracking={tracking} toggleTracker={toggleTracker} sunset={scene === 'sunset'} nextStudy={phase === 'break'}
        subject={scene === 'sunset' && !tracking && <StudySubjects
          locked={phase === 'focus' && locked}
          unassigned={type === SessionType.WORK && Boolean(currentSession) && !hasSubject}
        />} /></>}
    </div>

    return <section id="focus-timer" className={`${styles.timer} ${styles[variant]}`} aria-label={scene === 'rain' ? 'Rain timer' : 'Aesthetic study timer'} tabIndex={-1}>
      {scene === 'rain' ? <RainStage home={home} backdrop={backdrop}>{clock}</RainStage> : <FocusStage presentation="study" backdrop={backdrop} toolbarControls={<>
        {!sharedFocus && !view && <div className="sunset-summary">
          <p role="status">{status}</p>
          {completed}
        </div>}
        {!home && <a className="sunset-guide-link" href="#study-guide">Study guide <ChevronDown size={16} aria-hidden="true" /></a>}
      </>}>{clock}</FocusStage>}
    </section>
  }

  if (sharedFocus) return <section id="focus-timer">{sharedFocus}</section>

  return <section id="focus-timer" className={`${styles.timer} ${styles[variant]}`} aria-labelledby="local-timer-heading" tabIndex={-1}>
    <Scene variant={variant} />
    <aside className={styles.desk}>
      <p className={styles.eyebrow}>{config.name}</p>
      <h2 id="local-timer-heading">{config.caption}</h2>
      <label className={styles.intention}>{config.prompt}{goal}</label>
      <p className={styles.tip}>{config.tip}</p>
      {completed}
    </aside>
    <div className={styles.instrument}>
      {view ? <p className={styles.roomStatus}>{view.status}</p> : <p className={styles.phase}>{tracking ? 'Time tracker' : phase === 'focus' ? 'Time to study' : 'Time for a break'}</p>}
      {digits}
      {progress}
      {view ? view.below : <><p className={styles.status} role="status">{status}</p>
      <div className={styles.actions}>
        {primary}
        <button type="button" onClick={reset} disabled={!currentSession || busy}><RotateCcw size={16} aria-hidden="true" />{tracking ? 'Stop' : 'Reset'}</button>
      </div>
      <div className={styles.actions} role="group" aria-label="Timer mode">{modeSwitch}</div>
      {!tracking && <DurationFields {...settings} setDuration={setDuration} />}
      <SceneTools tracking={tracking} toggleTracker={toggleTracker} /></>}
    </div>
  </section>
}
