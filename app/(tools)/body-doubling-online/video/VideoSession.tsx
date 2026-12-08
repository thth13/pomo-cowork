'use client'

import Link from 'next/link'
import HomeLink from '@/components/HomeLink'
import AuthModal from '@/components/AuthModal'
import { useAuthStore } from '@/store/useAuthStore'
import { useEffect, useRef, useState } from 'react'
import { Check, Link2, Mic, MicOff, Pause, PhoneOff, Play, Settings, UserPlus, Users, Video, VideoOff } from 'lucide-react'
import useVideoRoom, { type Phase, type TimerSetting, type VideoRoomSnapshot } from './useVideoRoom'
import styles from './video.module.css'

function Desk({ stream, name, camera, mic, self = false }: {
  stream: MediaStream | null; name: string; camera: boolean; mic: boolean; self?: boolean
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [blocked, setBlocked] = useState(false)
  useEffect(() => {
    const element = video.current
    if (!element) return
    let active = true
    element.srcObject = stream
    setBlocked(false)
    if (stream) element.play().catch(() => { if (active) setBlocked(true) })
    return () => { active = false; element.srcObject = null }
  }, [stream])
  return <div className={styles.desk} data-camera={camera && !!stream}>
    <video ref={video} autoPlay playsInline muted={self} aria-label={name}
      style={{ opacity: camera && stream ? 1 : 0, transform: self ? 'scaleX(-1)' : undefined }} />
    {(!camera || !stream) && <span className={styles.initial} aria-hidden="true">{Array.from(name)[0]?.toUpperCase()}</span>}
    <span className={styles.caption}>{mic ? <Mic size={15} /> : <MicOff size={15} />}
      <span>{name}{self && ' (you)'}</span><span className="sr-only">{mic ? 'Microphone on' : 'Microphone off'}</span>
    </span>
    {blocked && <button className={styles.play} onClick={() => video.current?.play().then(() => setBlocked(false)).catch(() => setBlocked(true))}>Play {self ? 'preview' : 'partner media'}</button>}
  </div>
}

const phaseLabels: Record<Phase, string> = { focus: 'Focus', shortBreak: 'Short break', longBreak: 'Long break' }

function SettingField({ label, value, max, rounds = false, disabled, onChange }: {
  label: string
  value: number
  max: number
  rounds?: boolean
  disabled: boolean
  onChange: (value: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return <label className={styles.settingRow}>
    <span>{label}</span>
    <span className={styles.settingValue}>
      <input type="number" inputMode="numeric" min={rounds ? 2 : 1} max={max} step={1} disabled={disabled}
        value={draft ?? value} onFocus={event => event.currentTarget.select()} onBlur={() => setDraft(null)}
        onChange={event => {
          const input = event.currentTarget
          setDraft(input.value)
          if (input.value && input.validity.valid) onChange(input.valueAsNumber)
        }} />
      <span>{rounds ? 'rounds' : 'min'}</span>
    </span>
  </label>
}

function SharedClock({ deadline, snapshot, online, controlTimer, setReady, setTimerSetting }: {
  deadline: number | null
  snapshot: VideoRoomSnapshot
  online: boolean
  controlTimer: (action: 'pause' | 'resume') => void
  setReady: (ready: boolean) => void
  setTimerSetting: (key: TimerSetting, value: number) => void
}) {
  const { name, ready, members, phase, settings, focusRounds, pausedRemainingMs } = snapshot
  const paired = members.length > 0
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (deadline === null) return
    setNow(performance.now())
    const interval = window.setInterval(() => {
      const time = performance.now()
      setNow(time)
      if (time >= deadline) window.clearInterval(interval)
    }, 250)
    return () => window.clearInterval(interval)
  }, [deadline])
  const paused = pausedRemainingMs !== null
  const durationSeconds = settings[phase] * 60
  const remainingMs = deadline === null ? (pausedRemainingMs ?? durationSeconds * 1000) : deadline - now
  const seconds = Math.max(0, Math.min(durationSeconds, Math.ceil(remainingMs / 1000)))
  const running = deadline !== null
  const waitingForStart = !running && !paused
  const nextBreak = focusRounds + 1 >= settings.longBreakAfter ? 'longBreak' : 'shortBreak'
  const participants = [
    { id: 'self', name: `${name} (you)`, ready },
    ...members.map(member => ({ id: member.callId, name: member.name, ready: member.ready })),
  ]
  return <section className={styles.clock} aria-label="Shared Pomodoro timer">
    <div className={styles.clockMain}>
      <span role="timer" className={styles.digits}>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
      <div className={styles.clockCopy}>
        <h2 aria-live="polite">{phaseLabels[phase]}{paused ? ' · Paused' : ''}</h2>
        <p>{waitingForStart ? paired ? 'Starts when everyone is ready.' : 'Invite a friend to start.'
          : paused && !paired ? 'Waiting for a friend to resume.'
          : phase === 'focus' ? `Up next: ${phaseLabels[nextBreak]} · ${settings[nextBreak]} min`
          : 'Next focus starts when everyone is ready.'}</p>
      </div>
      <div className={styles.clockActions}>
        {waitingForStart ? (
          <button type="button" className="seo-button" disabled={!online || !paired} onClick={() => setReady(!ready)}>
            {ready ? 'Undo ready' : 'I’m ready'}
          </button>
        ) : (
          <button type="button" className={`seo-button ${styles.playback}`} aria-label={running ? 'Pause timer' : 'Resume timer'}
            disabled={!online || (paused && !paired)} onClick={() => controlTimer(running ? 'pause' : 'resume')}>
            {running ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
          </button>
        )}
        <details className={styles.clockSettings} onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
        }} onKeyDown={event => {
          if (event.key === 'Escape' && event.currentTarget.open) {
            event.currentTarget.open = false
            event.currentTarget.querySelector('summary')?.focus()
          }
        }}>
          <summary title="Timer settings"><Settings size={17} aria-hidden="true" /><span className="sr-only">Timer settings</span></summary>
          <div className={styles.duration}>
            <h3>Pomodoro settings</h3>
            {(['focus', 'shortBreak', 'longBreak'] as const).map(key =>
              <SettingField key={key} label={phaseLabels[key]} value={settings[key]}
                max={key === 'focus' ? 120 : key === 'shortBreak' ? 30 : 60}
                disabled={!online || (!waitingForStart && phase === key)}
                onChange={value => setTimerSetting(key, value)} />
            )}
            <SettingField label="Long break after" rounds value={settings.longBreakAfter} max={10}
              disabled={!online} onChange={value => setTimerSetting('longBreakAfter', value)} />
          </div>
        </details>
      </div>
    </div>
    {waitingForStart && <div className={styles.readiness}>
      <p className={styles.readyCount} role="status">{participants.filter(participant => participant.ready).length}/{participants.length} ready</p>
      <ul className={styles.readinessList} aria-label="Participant readiness">
        {participants.map(participant => <li title={participant.ready ? 'Ready' : 'Waiting'} key={participant.id} className={styles.readinessItem} data-ready={participant.ready}>
          <span className={styles.readyMark} aria-hidden="true" />
          <span className={styles.readyName}>{participant.name}</span>
          <span className="sr-only">{participant.ready ? 'Ready' : 'Waiting to confirm'}</span>
        </li>)}
      </ul>
    </div>}
  </section>
}

export default function VideoSession() {
  const room = useVideoRoom()
  const [name, setName] = useState('')
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle')
  const [register, setRegister] = useState(false)
  const user = useAuthStore(state => state.user)
  const authLoading = useAuthStore(state => state.isLoading)
  const accountName = user && !user.isAnonymous ? user.username : ''
  const displayName = accountName || name.trim()
  const camera = !!room.local?.getVideoTracks().length
  const mic = !!room.local?.getAudioTracks().length
  const inviteUrl = () => window.location.origin + window.location.pathname + '#' + room.invite

  useEffect(() => {
    if (copy !== 'copied') return
    const timeout = window.setTimeout(() => setCopy('idle'), 2500)
    return () => window.clearTimeout(timeout)
  }, [copy])

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(inviteUrl())
      setCopy('copied')
    } catch { setCopy('manual') }
  }

  return <main id="seo-content" className={'seo-content ' + styles.page} data-in-session={!!room.state && !room.ended}>
    {room.ended && <header className="seo-hero"><h1>Session closed</h1></header>}
    {room.ended ? <section className={styles.lobby}>
      <p role="status">{room.ended}</p>
      <Link className="seo-text-link" href="/body-doubling-online">Back to body doubling</Link>
    </section> : !room.state ? <form className={styles.entry} onSubmit={event => { event.preventDefault(); room.enter(displayName) }}>
      <div className={styles.cameraMark}><Video size={24} aria-hidden="true" /></div>
      <h1>{room.invite ? 'Join your friends' : 'Focus with friends'}</h1>
      <p>{room.preview?.hostName ? `${room.preview.hostName} invited you to a focus session.` : 'A private room for shared Pomodoro sessions and breaks.'}</p>
      {authLoading ? <p role="status">Loading your profile…</p> : accountName ? <p>Joining as <strong>{accountName}</strong></p> : <>
        <div><button type="button" className="seo-text-link" onClick={() => setRegister(true)}>Register</button> or <label htmlFor="guest-name">enter your name</label></div>
        <input id="guest-name" aria-label="Your name" autoComplete="given-name" maxLength={40} placeholder="Your name"
          value={name} onChange={event => setName(event.target.value)} required />
      </>}
      <button className="seo-button" disabled={authLoading || !room.online || room.entering || !displayName || (!!room.invite && !room.preview)}>
        {room.entering ? 'Opening room…' : room.invite ? 'Join session' : 'Create private room'}
      </button>
      <small>Camera and microphone start off.</small>
      {!room.online && <p role="status">{room.connectionIssue ? 'The video service is unreachable. Retrying…' : 'Connecting…'}</p>}
    </form> : <>
      <header className={styles.roomHeader}>
        <div>
          <HomeLink className={styles.wordmark}>Pomo Cowork</HomeLink>
          <h1>Focus with friends</h1>
        </div>
        <button className={styles.invite} type="button" onClick={copyLink} title="Copy invite link">
          {copy === 'copied' ? <Check size={17} /> : <Link2 size={17} />}
          <span aria-live="polite">{copy === 'copied' ? 'Link copied' : 'Invite friends'}</span>
        </button>
      </header>
      {copy === 'manual' && <label className={styles.manual}>Copy this private link
        <input readOnly value={inviteUrl()} onFocus={event => event.target.select()} />
      </label>}
      <section className={styles.call} aria-label="Video call">
        <div className={styles.desks}>
          <Desk self name={room.state.name} camera={camera} mic={mic} stream={room.local} />
          {room.state.members.length === 0 && <div className={styles.desk}>
            <span className={styles.initial} aria-hidden="true"><UserPlus size={24} /></span>
            <span className={styles.waitingCaption}>Waiting for a friend</span>
          </div>}
          {room.state.members.map(member => <Desk key={member.callId} name={member.name} camera={member.video}
            mic={member.audio && room.online} stream={room.remote[member.callId] ?? null} />)}
        </div>
        <div className={styles.controls}>
          <p className={styles.presence} role="status">
            <Users size={16} aria-hidden="true" />
            {!room.online ? 'Reconnecting…' : room.state.members.length ? `${room.state.members.length + 1} in room` : 'Just you'}
          </p>
          <div className={styles.devices} role="group" aria-label="Your devices">
            <button type="button" aria-label="Microphone" aria-pressed={mic} title={mic ? 'Mute microphone' : 'Turn microphone on'}
              disabled={!room.online || room.busy} onClick={() => room.toggle('audio')}>
              {mic ? <Mic size={18} /> : <MicOff size={18} />}
            </button>
            <button type="button" aria-label="Camera" aria-pressed={camera} title={camera ? 'Turn camera off' : 'Turn camera on'}
              disabled={!room.online || room.busy} onClick={() => room.toggle('video')}>
              {camera ? <Video size={18} /> : <VideoOff size={18} />}
            </button>
          </div>
          <button className={styles.leave} type="button" aria-label="Leave session" title="Leave session" disabled={!room.online} onClick={room.leave}>
            <PhoneOff size={16} /><span>Leave</span>
          </button>
        </div>
      </section>
      {room.mediaError && <p role="alert">{room.mediaError}</p>}
      {room.callError && <p role="alert">The media connection failed. <button className="seo-text-link" onClick={room.retry}>Reconnect video and audio</button></p>}
      <SharedClock deadline={room.deadline} snapshot={room.state} online={room.online && !room.entering}
        controlTimer={room.controlTimer} setReady={room.setReady} setTimerSetting={room.setTimerSetting} />
    </>}
    {register && <AuthModal isOpen initialMode="register" onClose={() => setRegister(false)} />}
  </main>
}
