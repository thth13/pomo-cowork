'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Flame, LogOut, ListChecks, RotateCw, SkipForward, Video, VideoOff } from 'lucide-react'
import { useQuickTasks } from '@/hooks/useQuickTasks'
import { useTimerStore } from '@/store/useTimerStore'
import { useI18n } from '../I18nProvider'
import { MyPortrait, PixelHeart, Portrait } from './Portrait'
import { useAuthStore } from '@/store/useAuthStore'
import { useNotifications } from '@/hooks/useNotifications'
import { useWakeLock } from '@/hooks/useWakeLock'
import type { Round, Send } from '@/lib/friends/types'
import { clock, copy, formatMinutes, type Friend } from './friends'
import { usePairVideo } from './usePairVideo'
import styles from './SharedSession.module.css'

function VideoTile({ stream, name }: { stream: MediaStream; name: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const video = ref.current
    if (!video) return
    video.srcObject = stream
    return () => { video.srcObject = null }
  }, [stream])
  return <div className={styles.videoTile}>
    <video autoPlay muted playsInline ref={ref} aria-label={name} />
    <span>{name}</span>
  </div>
}

export default function SharedSession({ round, person, send, saving, offset, onInviteAgain, error, retry: sync }: {
  round: Round
  person: Friend
  send: Send
  saving: boolean
  offset: number
  error: string
  retry: () => void
  onInviteAgain: () => void
}) {
  const { language } = useI18n()
  const t = copy[language]
  const stage = useRef<HTMLElement>(null)
  const [now, setNow] = useState(() => Date.now() + offset)
  const options = useTimerStore(state => state.taskOptions)
  const { loading, loadError, retry } = useQuickTasks(!round.complete)
  const { projects, groups } = useMemo(() => {
    const sorted = options.filter(item => !item.completed).sort((a, b) => a.title.localeCompare(b.title, language))
    const projects = sorted.filter(item => !item.parentId)
    const groups = new Map(projects.map(project => [project.id, [] as typeof sorted] as const))
    for (const item of sorted) {
      if (item.parentId) groups.get(item.parentId)?.push(item)
    }
    return { projects, groups }
  }, [options, language])
  const task = options.find(item => item.id === round.taskId)
  const lastHeart = useRef(round.heart)
  const [reaction, setReaction] = useState<'sent' | 'reply' | null>(null)
  const running = !round.waiting && !round.complete
  useWakeLock(running)
  const video = usePairVideo(running && !round.alone && !error ? round.id : null)
  const settings = useAuthStore(state => state.user?.settings)
  const { playSound, showNotification } = useNotifications(
    settings?.notificationsEnabled ?? true, settings?.soundEnabled ?? true, settings?.soundVolume ?? 0.5,
    settings?.startSound, settings?.stopSound,
  )
  const length = Math.max(1, round.end - round.start)
  const resting = round.phase === 'break'
  const { plan, index } = round
  const phase = resting ? t.rest : t.focus
  const status = round.waiting
    ? round.ready ? `${t.waiting} ${person.name}` : t.readyHint
    : round.complete ? t.finished : `${phase} ${index}/${plan.breaks + (resting ? 0 : 1)} · ${person.name}`

  const transition = round.waiting ? 'waiting' : round.complete ? 'complete' : String(round.start)
  const lastPhase = useRef(transition)
  useEffect(() => {
    if (transition === lastPhase.current) return
    playSound(lastPhase.current === 'waiting' ? 'start' : 'end')
    lastPhase.current = transition
    if (document.hidden) showNotification('Focus Friends', status)
  }, [transition, status, playSound, showNotification])

  useEffect(() => {
    // Move focus after the native friends dialog restores it to the sidebar.
    const frame = requestAnimationFrame(() => {
      stage.current?.focus({ preventScroll: true })
      stage.current?.scrollIntoView({ block: 'center' })
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  useEffect(() => {
    const previousTitle = document.title
    let title: string
    let timeout: number
    function tick() {
      window.clearTimeout(timeout)
      const stamp = Date.now() + offset
      setNow(stamp)
      const remaining = (round.waiting ? round.readyUntil : round.end) - stamp
      const label = round.waiting ? t.preparing : round.complete ? t.finished : phase + ' ' + clock(remaining)
      title = `${label} · ${person.name} | Focus Friends`
      document.title = title
      if (!round.complete && remaining > 0) timeout = window.setTimeout(tick, remaining % 1000 || 1000)
    }
    tick()
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearTimeout(timeout)
      document.removeEventListener('visibilitychange', tick)
      if (document.title === title) document.title = previousTitle
    }
  }, [round.end, round.readyUntil, round.waiting, t.preparing, round.complete, person.name, phase, t.finished, offset])

  useEffect(() => {
    if (round.heart > lastHeart.current && running) setReaction('reply')
    lastHeart.current = round.heart
  }, [round.heart, running])

  useEffect(() => {
    if (!reaction) return
    const id = window.setTimeout(() => setReaction(null), 2200)
    return () => window.clearTimeout(id)
  }, [reaction])

  function leave() {
    video.stop()
    void send({ action: 'leave', id: round.id })
  }
  return <section ref={stage} id="friends-session" tabIndex={-1} className={styles.stage}
    aria-label={`Focus Friends · ${person.name}`} data-no-translate lang={language}>
    {running && video.camera && <div className={styles.videoRow}>
      <VideoTile stream={video.camera} name={t.you} />
      {video.remote && <VideoTile stream={video.remote} name={person.name} />}
    </div>}
    {video.failed && <small role="alert">{t.videoError}</small>}
    {video.camera && !video.remote && <small role="status">{t.waitingVideo}</small>}
    {video.invited && !video.camera && <small role="status">{person.name} · {t.videoHint}</small>}
    {error && <div role="alert">{error} <button type="button" onClick={sync}>{t.retry}</button></div>}
    {running && round.alone ? <div className={styles.departure} role="alert">
      <LogOut size={22} aria-hidden="true" />
      <div>
        <strong>{t.partnerLeft(person.name)}</strong>
        <span>{phase} · {t.timerContinues}</span>
      </div>
    </div> : <div className={styles.heading}>
      <span className={styles.status} role="status">
        {round.complete ? <Check size={16} /> : <i aria-hidden="true" />}
        {running && reaction ? reaction === 'sent' ? t.sentHeart : `${person.name} ${t.reply}` : status}
      </span>
    </div>}

    {round.waiting
      ? <div className={styles.plan}>
        <strong>{round.joinId && !round.tracker ? t.timeLeft : t.focus} · {round.joinId && !round.tracker ? clock(round.end - now) : `${plan.minutes} ${t.minutes}`}</strong>
        {plan.breaks > 0 && <span>{t.breaks} · {plan.breaks} × {plan.rest} {t.minutes}</span>}
      </div>
      : round.complete
      ? <div className={styles.result}>{Math.round(round.focusedSeconds / 60)} {t.minutes} {t.together}</div>
      : <div className={styles.clock} role="timer" aria-label={t.remaining}>
        {clock(Math.min(length, round.end - now))}
      </div>}
    {!round.waiting && <progress className={styles.track} max={length} value={round.complete ? length : Math.max(0, now - round.start)}
      aria-label={t.duration} />}

    {running && <div className={styles.next}>{t.next} · {round.alone ? t.finished : resting ? `${t.focus} ${plan.minutes} ${t.minutes}`
      : index <= plan.breaks ? `${t.rest} ${plan.rest} ${t.minutes}` : t.finished}</div>}
    <div className={styles.pair}>
      <div className={styles.member}>
        <MyPortrait size={60} />
        <strong>{t.you}</strong>
        {round.waiting && <small className={styles.readiness} data-ready={round.ready}>
          {round.ready && <Check size={13} />}{round.ready ? t.ready : t.preparing}
        </small>}
        {round.complete ? <span title={task?.title}>{task?.title}</span> :
          loadError ? <button type="button" onClick={retry}>{t.retryTasks}</button> :
          <label className={styles.task} title={task?.title ?? t.taskHint}>
            <ListChecks size={16} aria-hidden="true" />
            <span>
              <small>{task?.parentId ? task.projectTitle : t.projects}</small>
              <strong>{task?.title ?? (loading ? '…' : projects.length ? t.task : t.noTasks)}</strong>
            </span>
            <ChevronDown size={14} aria-hidden="true" />
            <select aria-label={t.task} value={task?.id ?? ''} disabled={saving || !projects.length}
              onChange={event => {
                const id = event.currentTarget.value
                void send({ action: 'task', id: round.id, taskId: id || null })
              }}>
              <option value="">{t.noTask}</option>
              <optgroup label={t.projects}>
                {projects.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
              </optgroup>
              {projects.map(project => {
                const children = groups.get(project.id)
                return !!children?.length && <optgroup key={project.id} label={project.title}>
                  {children.map(item =>
                    <option key={item.id} value={item.id}>{item.title}</option>)}
                </optgroup>
              })}
            </select>
          </label>}
      </div>
      <div className={styles.link}>
        {running && !round.alone ? <button className={styles.heart} type="button" aria-label={`${t.cheer} · ${person.name}`}
          title={t.cheer} data-reaction={reaction} disabled={saving || reaction === 'sent'}
          onClick={async () => { if (await send({ action: 'heart', id: round.id })) setReaction('sent') }}><PixelHeart /></button> : <PixelHeart />}
      </div>
      <div className={styles.member}>
        <Portrait person={person} size={60} />
        <strong>{person.name}</strong>
        {round.waiting && <small className={styles.readiness} data-ready={round.partnerReady}>
          {round.partnerReady && <Check size={13} />}{round.partnerReady ? t.ready : t.preparing}
        </small>}
        <span>{round.alone && running ? t.left : resting ? t.rest : round.partnerTask ?? (round.waiting ? t.noTask : round.complete ? '' : t.focused)}</span>
      </div>
    </div>

    {person.group === 'friends' && (resting || round.complete) && <div className={styles.summary}>
      <span><Flame size={16} />{t.streak} · {person.streak} {person.streak === 1 ? t.day : t.days}</span>
      <span>{t.week} · {formatMinutes(person.week, language)}</span>
    </div>}
    {round.waiting && <small className={styles.hint}>{t.publicHint}</small>}
    <div className={styles.controls}>
      {round.complete ? <>
        {person.group === 'friends' && <button type="button" className={styles.primary} disabled={saving} onClick={onInviteAgain}>
          <RotateCw size={15} />{t.again}
        </button>}
        <button type="button" disabled={saving} onClick={leave}>{t.done}<ChevronRight size={15} /></button>
      </> : <>
        {round.waiting && <button type="button" className={styles.primary} disabled={saving || round.ready || now >= round.readyUntil}
          onClick={() => void send({ action: 'ready', id: round.id })}><Check size={16} />{t.ready}</button>}
        {running && !round.alone && <button type="button" className={styles.videoToggle} title={t.videoHint}
          aria-pressed={!!video.camera || video.pending} onClick={video.toggle}>
          {video.camera ? <Video size={16} /> : <VideoOff size={16} />}{t.video}
        </button>}
        <button type="button" className={styles.leave} disabled={saving} onClick={leave}><LogOut size={15} />{t.leave}</button>
        {running && !round.alone && <button type="button" disabled={saving || now >= round.end}
          onClick={() => void send({ action: 'skip', id: round.id, end: round.end })}><SkipForward size={15} />{t.skip}</button>}
      </>}
    </div>
    {round.waiting && <small className={styles.expiry}>{t.expires} · {clock(round.readyUntil - now)}</small>}
  </section>
}
