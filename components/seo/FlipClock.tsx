'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Pause, Play, RotateCcw, Settings } from 'lucide-react'
import { Barlow_Semi_Condensed, DM_Serif_Display, Fredoka, Righteous } from 'next/font/google'
import { useI18n } from '@/components/I18nProvider'
import PomodoroTimer, { type TimerFaceProps } from '@/components/PomodoroTimer'
import { useLocalStudyTimer } from '@/hooks/useLocalStudyTimer'
import { useTimerStore } from '@/store/useTimerStore'
import { SessionType } from '@/types'
import FlipCoworkers from './FlipCoworkers'
import FocusStage from './FocusStage'
import styles from './FlipClock.module.css'

const digits = Barlow_Semi_Condensed({ subsets: ['latin'], weight: '600', variable: '--font-flip' })
// Fetched only once a style that uses them is chosen.
const serif = DM_Serif_Display({ subsets: ['latin'], weight: '400', variable: '--font-flip-serif', preload: false })
const retro = Righteous({ subsets: ['latin'], weight: '400', variable: '--font-flip-retro', preload: false })
const soft = Fredoka({ subsets: ['latin'], weight: '600', variable: '--font-flip-soft', preload: false })

const LOOKS = [
  { id: 'moss', en: 'Moss', es: 'Musgo' },
  { id: 'station', en: 'Station', es: 'Estación' },
  { id: 'porcelain', en: 'Porcelain', es: 'Porcelana' },
  { id: 'seventies', en: 'Seventies', es: 'Años setenta' },
  { id: 'blossom', en: 'Blossom', es: 'Flor de cerezo' },
  { id: 'night', en: 'Night', es: 'Noche' },
] as const
type Look = (typeof LOOKS)[number]['id']
const LOOK_KEY = 'pomo:flip-clock-style'

const FALL_MS = 640
const IDLE_MS = 3000
const BLANK = { text: '', mark: '' }

type Mode = 'clock' | 'pomodoro' | 'stopwatch'

export default function FlipClock({ title }: { title: string }) {
  const [now, setNow] = useState<Date | null>(null)
  const [twelveHour, setTwelveHour] = useState(false)
  const [showSeconds, setShowSeconds] = useState(true)
  const [look, setLook] = useState<Look>('moss')
  const [mode, setMode] = useState<Mode>('clock')
  const stopwatch = useLocalStudyTimer(0, true)
  const [idle, setIdle] = useState(false)
  const { language } = useI18n()
  const es = language === 'es'
  // One stable element, so the clock's ticks never re-register the shared timer.
  const pomodoro = useMemo(() => <PomodoroTimer idleTitle={title} keepMainTimerVisible face={PomodoroFace} />, [title])

  // Coming back to a session that is already going opens it.
  useEffect(() => {
    if (useTimerStore.getState().currentSession) setMode('pomodoro')
  }, [])

  useEffect(() => {
    try {
      const saved = LOOKS.find(({ id }) => id === localStorage.getItem(LOOK_KEY))
      if (saved) setLook(saved.id)
    } catch { /* Without storage the clock opens in its default style. */ }
  }, [])

  const chooseLook = (id: Look) => {
    setLook(id)
    try { localStorage.setItem(LOOK_KEY, id) } catch { /* The choice still lasts for this visit. */ }
  }

  useEffect(() => {
    let timer = 0
    // Aim at the next second boundary, so leaves fall when the second changes.
    const tick = () => {
      const date = new Date()
      setNow(date)
      timer = window.setTimeout(tick, 1000 - date.getMilliseconds() + 5)
    }
    tick()
    return () => window.clearTimeout(timer)
  }, [])

  // Fullscreen hides the controls and pointer until someone reaches for them.
  useEffect(() => {
    let timer = 0
    const wake = (event?: Event) => {
      // Browsers also send moves while the pointer rests, e.g. after a layout change.
      if (event instanceof PointerEvent && event.type === 'pointermove' && !event.movementX && !event.movementY) return
      setIdle(false)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setIdle(true), IDLE_MS)
    }
    const events = ['pointermove', 'pointerdown', 'keydown', 'fullscreenchange'] as const
    wake()
    events.forEach(event => document.addEventListener(event, wake))
    return () => {
      window.clearTimeout(timer)
      events.forEach(event => document.removeEventListener(event, wake))
    }
  }, [])

  const hours = now?.getHours() ?? null
  const minutes = now?.getMinutes() ?? null
  const shownHours = hours === null ? null : twelveHour ? hours % 12 || 12 : hours
  const mark = hours !== null && twelveHour ? (hours >= 12 ? 'PM' : 'AM') : ''
  const label = shownHours === null || minutes === null ? undefined : `${shownHours}:${pad(minutes)}${mark && ` ${mark}`}`

  return <section id="focus-timer" tabIndex={-1} aria-labelledby="timer-heading" data-idle={idle || undefined} data-look={look}
    className={`${styles.clock} ${digits.variable} ${serif.variable} ${retro.variable} ${soft.variable}`}>
    <h2 id="timer-heading" className="sr-only">{es ? 'Reloj flip online' : 'Your online flip clock'}</h2>
    <FocusStage presentation="study" toolbarControls={<>
      <fieldset className={styles.looks}>
        <legend className="sr-only">{es ? 'Estilo del reloj' : 'Clock style'}</legend>
        {LOOKS.map(option => <label key={option.id} className={styles.look} data-look={option.id} title={option[es ? 'es' : 'en']}>
          <input type="radio" name="flip-clock-style" value={option.id} checked={look === option.id} onChange={() => chooseLook(option.id)} className="sr-only" />
          <span className={styles.swatch} aria-hidden="true" />
          <span className="sr-only">{option[es ? 'es' : 'en']}</span>
        </label>)}
      </fieldset>
      {mode === 'clock' && <><button type="button" className={styles.option} aria-pressed={twelveHour} onClick={() => setTwelveHour(value => !value)}>{es ? 'Formato de 12 horas' : '12-hour clock'}</button>
      <button type="button" className={styles.option} aria-pressed={showSeconds} onClick={() => setShowSeconds(value => !value)}>{es ? 'Mostrar segundos' : 'Show seconds'}</button></>}
    </>}>
      <div className={styles.modes} role="group" aria-label={es ? 'Modo' : 'Mode'}>
        <button type="button" className={styles.option} aria-pressed={mode === 'clock'} onClick={() => setMode('clock')}>{es ? 'Reloj' : 'Clock'}</button>
        <button type="button" className={styles.option} aria-pressed={mode === 'pomodoro'} onClick={() => setMode('pomodoro')}>Pomodoro{mode !== 'pomodoro' && <RunningTime />}</button>
        <button type="button" className={styles.option} aria-pressed={mode === 'stopwatch'} onClick={() => setMode('stopwatch')}>{es ? 'Cronómetro' : 'Stopwatch'}{mode !== 'stopwatch' && stopwatch.status !== 'idle' && <span className={styles.running}>{clockTime(stopwatch.seconds)}</span>}</button>
      </div>
      <div className={styles.face} hidden={mode !== 'clock'} data-small={showSeconds || undefined}>
        <div className={styles.time} role="timer" aria-label={label}>
          <FlipUnit key="h" value={shownHours} first={twelveHour ? 1 : 0} count={twelveHour ? 12 : 24} leadIn={5} padded={!twelveHour} mark={mark} />
          <FlipUnit key="m" value={minutes} count={60} leadIn={8} />
          {showSeconds && <FlipUnit key="s" value={now?.getSeconds() ?? null} count={60} leadIn={4} small />}
        </div>
        <p className={styles.date}>{now ? now.toLocaleDateString(es ? 'es' : 'en', { weekday: 'long', month: 'long', day: 'numeric' }) : '\u00a0'}</p>
        <noscript><p>{es ? 'Activa JavaScript para ver la hora.' : 'Enable JavaScript to see the time.'}</p></noscript>
      </div>
      <div className={styles.slot} hidden={mode !== 'pomodoro'}>{pomodoro}</div>
      {mode === 'stopwatch' && <DurationFace seconds={stopwatch.seconds} label={es ? 'Tiempo transcurrido' : 'Elapsed time'}>
        <div className={styles.controls}>
          <PrimaryButton running={stopwatch.status === 'running'} onClick={stopwatch.status === 'running' ? stopwatch.pause : stopwatch.start}
            label={stopwatch.status === 'running' ? (es ? 'Pausar' : 'Pause') : stopwatch.status === 'paused' ? (es ? 'Reanudar' : 'Resume') : (es ? 'Iniciar' : 'Start')} />
          <button type="button" className={styles.option} disabled={stopwatch.status === 'idle'} onClick={() => stopwatch.reset(0)}><RotateCcw size={16} aria-hidden="true" />{es ? 'Reiniciar' : 'Reset'}</button>
        </div>
        <p className={styles.hint}>{es ? 'No se guarda. Recargar lo reinicia.' : 'Not saved. Reloading resets it.'}</p>
      </DurationFace>}
    </FocusStage>
  </section>
}

const pad = (value: number) => String(value).padStart(2, '0')

function clockTime(seconds: number) {
  const hours = Math.floor(seconds / 3600)
  return `${hours ? `${hours}:` : ''}${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`
}

/** Keeps a running session in sight while another mode is open. */
function RunningTime() {
  const active = useTimerStore(state => Boolean(state.currentSession) && state.currentSession?.type !== SessionType.TIME_TRACKING)
  const seconds = useTimerStore(state => state.timeRemaining)
  return active ? <span className={styles.running}>{clockTime(seconds)}</span> : null
}

function PrimaryButton({ running, label, disabled, onClick }: { running: boolean; label: string; disabled?: boolean; onClick: () => void }) {
  const Icon = running ? Pause : Play
  return <button type="button" className={styles.primary} disabled={disabled} onClick={onClick}><Icon size={17} fill="currentColor" aria-hidden="true" />{label}</button>
}

/** Minutes and seconds on full leaves; past an hour, seconds move to the small one. */
function DurationFace({ seconds, label, children }: { seconds: number; label: string; children: ReactNode }) {
  const hours = Math.floor(seconds / 3600)
  return <div className={styles.face} data-timer data-small={hours > 0 || undefined}>
    <div className={styles.time} role="timer" aria-label={`${label}: ${clockTime(seconds)}`}>
      {hours > 0 && <FlipUnit key="h" value={hours} count={100} leadIn={0} padded={false} />}
      <FlipUnit key="m" value={Math.floor(seconds / 60) % 60} count={60} leadIn={0} />
      <FlipUnit key="s" value={seconds % 60} count={60} leadIn={0} small={hours > 0} />
    </div>
    <div className={styles.below}>{children}</div>
  </div>
}

/** The shared Pomodoro timer on flip leaves; sessions are saved and visible to others as usual. */
function PomodoroFace({ actions, seconds, type, changeType, openSettings }: TimerFaceProps) {
  const { t, language } = useI18n()
  const { currentSession, isRunning, isPaused, isStarting, isStopping, isPausing, isResuming } = actions
  const busy = isStarting || isStopping || isPausing || isResuming
  const types: [SessionType, string][] = [[SessionType.WORK, t.timer.focus], [SessionType.SHORT_BREAK, t.timer.shortBreak], [SessionType.LONG_BREAK, t.timer.longBreak]]
  const typeLabel = types.find(([value]) => value === type)?.[1] ?? t.timer.timeTracking
  // A session still being created has no server id to pause yet.
  const pending = Boolean(currentSession?.id.startsWith('temp_'))

  return <DurationFace seconds={seconds} label={typeLabel}>
    <div className={styles.controls}>
      <PrimaryButton running={isRunning} disabled={busy || pending}
        onClick={() => void (currentSession ? isPaused ? actions.onResume() : actions.onPause() : actions.onStart())}
        label={isRunning ? t.timer.pause : isPaused ? t.timer.resume : t.timer.start} />
      {currentSession ? <>
        <button type="button" className={styles.option} disabled={busy} onClick={() => void actions.onStop()}><RotateCcw size={16} aria-hidden="true" />{t.timer.stop}</button>
        <span className={styles.hint}>{typeLabel}</span>
      </> : <>
        {type === SessionType.TIME_TRACKING ? <span className={styles.hint}>{typeLabel}</span> : <div className={styles.types} role="group" aria-label={language === 'es' ? 'Tipo de sesión' : 'Session type'}>
          {types.map(([value, label]) => <button key={value} type="button" className={styles.option} aria-pressed={type === value} disabled={busy} onClick={() => changeType(value)}>{label}</button>)}
        </div>}
        <button type="button" className={styles.option} aria-label={t.settingsModal.title} title={t.settingsModal.title} onClick={() => {
          document.dispatchEvent(new Event('pomo:leave-stage'))
          openSettings()
        }}><Settings size={17} aria-hidden="true" /></button>
      </>}
    </div>
    <FlipCoworkers />
  </DurationFace>
}

interface FlipUnitProps {
  value: number | null
  count: number
  first?: number
  /** Leaves that riffle past before the clock first settles on the time. */
  leadIn: number
  padded?: boolean
  mark?: string
  small?: boolean
}

function FlipUnit({ value, count, first = 0, leadIn, padded = true, mark = '', small = false }: FlipUnitProps) {
  const [leaf, setLeaf] = useState({ current: BLANK, previous: BLANK, turn: 0, duration: FALL_MS })
  const remaining = useRef(leadIn)

  useEffect(() => {
    if (value === null) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) remaining.current = 0
    let timer = 0
    const step = () => {
      const left = remaining.current
      const shown = ((value - first - left) % count + count) % count + first
      const face = { text: padded ? pad(shown) : String(shown), mark }
      // Each riffled leaf takes a little longer than the one before it.
      const duration = left ? 100 + (leadIn - left) * 22 : FALL_MS
      setLeaf(leaf => leaf.current.text === face.text && leaf.current.mark === mark ? leaf : { current: face, previous: leaf.current, turn: leaf.turn + 1, duration })
      if (!left) return
      timer = window.setTimeout(() => {
        remaining.current = left - 1
        step()
      }, duration)
    }
    step()
    return () => window.clearTimeout(timer)
  }, [value, first, count, padded, mark, leadIn])

  const { current, previous, turn, duration } = leaf
  const falling = current !== previous
  const settle = () => setLeaf(leaf => leaf.turn === turn ? { ...leaf, previous: leaf.current } : leaf)

  return <span className={`${styles.unit}${small ? ` ${styles.small}` : ''}`} style={{ '--fall': `${duration}ms` } as React.CSSProperties} aria-hidden="true">
    <Half side="top" {...current} />
    <Half side="bottom" text={(falling ? previous : current).text} />
    {falling && <span key={turn} className={styles.leaf} onAnimationEnd={event => { if (event.target === event.currentTarget) settle() }}>
      <Half side="top" {...previous} />
      <Half side="bottom" text={current.text} />
    </span>}
    {falling && <span key={`shade-${turn}`} className={styles.shade} />}
  </span>
}

function Half({ side, text, mark }: { side: 'top' | 'bottom'; text: string; mark?: string }) {
  return <span className={`${styles.half} ${styles[side]}`}>
    <span className={styles.digits}>{text}</span>
    {mark && <span className={styles.mark}>{mark}</span>}
  </span>
}
