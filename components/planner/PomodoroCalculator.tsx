'use client'

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type RefObject } from 'react'
import { ArrowRight, Check, ChevronDown, Coffee, Download, Pause, Play, Printer, RotateCcw, Square } from 'lucide-react'
import UnsavedChangesGuard from '@/components/journal/UnsavedChangesGuard'
import { useLocalStudyTimer } from '@/hooks/useLocalStudyTimer'
import { usePlannerSnapshot } from '@/hooks/usePlannerSnapshot'
import { fromPlannerDraft, plannerCsv, type PlannerDraft } from '@/lib/plannerStorage'
import { buildStudyPlan, calculatePomodoros, dateKeyLocal, plannerTemplates, PlannerValidationError, type PlannerFieldErrors, type PlannerInput, type PlannedSession, type PomodoroCalculation } from '@/lib/studyPlanner'
import shared from './StudyPlanner.module.css'
import styles from './PomodoroCalculator.module.css'

const template = plannerTemplates.calculator
const budgets = [30, 60, 90, 120]
const rhythms = [
  { name: 'Classic', work: 25, rest: 5 },
  { name: 'Deep focus', work: 50, rest: 10 },
]

type TimingField = 'availableMinutes' | 'workMinutes' | 'breakMinutes'
type Interval = { phase: 'focus'; session: PlannedSession; index: number; startedAt: number }
  | { phase: 'break'; startedAt: number }

function getPreview(draft: PlannerDraft | undefined, committed: PlannerInput | null | undefined): {
  calculation: PomodoroCalculation | null
  timing: Pick<PlannerInput, TimingField>
  sameTiming: boolean
  input: PlannerInput | null
  errors: PlannerFieldErrors
} {
  const { availableMinutes, workMinutes, breakMinutes } = draft ? fromPlannerDraft(draft) : template
  const previous = committed && committed.availableMinutes === availableMinutes
    && committed.workMinutes === workMinutes && committed.breakMinutes === breakMinutes ? committed : null
  const sameTiming = previous !== null
  const timing = { availableMinutes, workMinutes, breakMinutes }
  try {
    const calculation = calculatePomodoros(availableMinutes, workMinutes, breakMinutes)
    if (!draft) return { calculation, timing, sameTiming, input: null, errors: {} }

    const date = previous?.startDate ?? dateKeyLocal(new Date())
    const input: PlannerInput = {
      ...timing, startDate: date, deadline: date, weekdays: template.weekdays,
      topics: [{
        id: previous?.topics[0]?.id ?? template.topics[0].id,
        name: draft.topics[0]?.name.trim() || template.topics[0].name,
        sessions: Math.max(1, calculation.sessions),
      }],
    }
    return { calculation, timing, sameTiming, input, errors: {} }
  } catch (error) {
    if (!(error instanceof PlannerValidationError)) throw error
    return { calculation: null, timing, sameTiming, input: null, errors: error.errors }
  }
}

function formatMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return hours ? `${hours}h${remainder ? ` ${remainder}m` : ''}` : `${minutes}m`
}

function Countdown({ run, minutes, action, onFinish, onStop }: {
  run: Interval; minutes: number; action: RefObject<HTMLButtonElement>; onFinish: () => void; onStop: () => void
}) {
  const timer = useLocalStudyTimer(minutes * 60, false, {
    status: 'running', remainingMs: minutes * 60_000, endsAt: run.startedAt + minutes * 60_000,
  })
  const finish = useRef(onFinish)
  const reported = useRef(false)
  finish.current = onFinish

  useEffect(() => {
    if (timer.status === 'finished' && !reported.current) {
      reported.current = true
      finish.current()
    }
  }, [timer.status])

  const running = timer.status === 'running'
  const digits = `${String(Math.floor(timer.seconds / 60)).padStart(2, '0')}:${String(timer.seconds % 60).padStart(2, '0')}`
  return <>
    <p className={styles.digits} role="timer" aria-live="off" aria-label={`${run.phase === 'break' ? 'Break' : 'Focus'} time remaining`}>{digits}</p>
    <div className={styles.timerActions}>
      <button ref={action} type="button" className={styles.primary} onClick={running ? timer.pause : timer.start}>
        {running ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
        {running ? 'Pause' : timer.status === 'paused' ? 'Resume' : run.phase === 'break' ? 'Start break' : 'Start focus'}
      </button>
      <button type="button" onClick={() => { timer.reset(minutes * 60); action.current?.focus() }}><RotateCcw size={15} aria-hidden="true" />Reset</button>
      <button type="button" onClick={onStop}><Square size={14} aria-hidden="true" />Stop</button>
    </div>
  </>
}

export default function PomodoroCalculator() {
  const composing = useRef(false)
  const { snapshot, setSnapshot, storage, restoration, retrySaving, resolveConflict } = usePlannerSnapshot('calculator', composing)
  const [customOpen, setCustomOpen] = useState(false)
  const [run, setRun] = useState<Interval | null>(null)
  const [breakPending, setBreakPending] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const [feedback, setFeedback] = useState('')
  const [leaveAllowed, setLeaveAllowed] = useState(false)
  const station = useRef<HTMLDivElement>(null)
  const action = useRef<HTMLButtonElement>(null)
  const budgetInput = useRef<HTMLInputElement>(null)
  const draft = snapshot?.draft
  const committed = snapshot?.committed
  const { calculation, timing, sameTiming, input, errors } = useMemo(() => getPreview(draft, committed), [draft, committed])
  const sessions = useMemo(() => input ? buildStudyPlan(input).days[0].sessions : [], [input])
  const savedCompletions = new Set(sameTiming ? snapshot?.completed : [])
  const completed = new Set(sessions.filter(session => savedCompletions.has(session.id)).map(session => session.id))
  const completedCount = completed.size
  const nextIndex = sessions.findIndex(session => !completed.has(session.id))
  const count = calculation?.sessions ?? 0
  const allDone = count > 0 && completedCount === count
  const needsNewRound = Boolean(snapshot?.completed.length && !sameTiming)
  const takingBreak = breakPending && sameTiming && nextIndex !== -1
  const rhythm = rhythms.find(({ work, rest }) => work === timing.workMinutes && rest === timing.breakMinutes)
  const showCustom = customOpen || !rhythm
  const task = draft?.topics[0]?.name ?? ''
  const taskName = task.trim()
  const guardLeaving = !leaveAllowed && (Boolean(run) || storage === 'error' || storage === 'conflict')

  useEffect(() => {
    if (!guardLeaving) return
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [guardLeaving])

  const focusAction = () => window.requestAnimationFrame(() => action.current?.focus())

  function updateDraft(changes: Partial<PlannerDraft>) {
    if (run) return
    setSnapshot(current => current ? { ...current, draft: { ...current.draft, ...changes } } : current)
    setFeedback('')
  }

  function restoreTiming() {
    if (!committed) return
    setCustomOpen(false)
    updateDraft({
      availableMinutes: String(committed.availableMinutes),
      workMinutes: String(committed.workMinutes),
      breakMinutes: String(committed.breakMinutes),
    })
    budgetInput.current?.focus()
  }

  function startFocus(index: number, newRound = false) {
    const session = sessions[index]
    if (!snapshot || !input || !session || run || (!newRound && completed.has(session.id))) return
    const date = newRound || !sameTiming ? dateKeyLocal(new Date()) : input.startDate
    const round = date === input.startDate ? input : { ...input, startDate: date, deadline: date }
    const selected = round === input ? session : buildStudyPlan(round).days[0].sessions[index]
    setSnapshot({ ...snapshot, committed: round, completed: newRound ? [] : Array.from(completed) })
    setRun({ phase: 'focus', session: selected, index, startedAt: Date.now() })
    setBreakPending(false)
    setAnnouncement(`Focus session ${index + 1} of ${count} started.`)
    focusAction()
  }

  function startBreak() {
    setRun({ phase: 'break', startedAt: Date.now() })
    setBreakPending(false)
    setAnnouncement('Break started.')
    focusAction()
  }

  function finishInterval() {
    if (!run) return
    if (run.phase === 'focus') {
      const id = run.session.id
      setSnapshot(current => current && !current.completed.includes(id) ? { ...current, completed: [...current.completed, id] } : current)
      const remaining = sessions.some(session => session.id !== id && !completed.has(session.id))
      setBreakPending(remaining && run.index < count - 1 && timing.breakMinutes > 0)
      setAnnouncement(remaining ? `Focus session ${run.index + 1} complete.` : 'Round complete.')
    } else {
      setAnnouncement('Break complete. Your next session is ready.')
    }
    if (station.current?.contains(document.activeElement)) focusAction()
    setRun(null)
  }

  function stopInterval() {
    setRun(null)
    setAnnouncement('Timer stopped.')
    focusAction()
  }

  function checkSession(id: string, checked: boolean) {
    if (!snapshot || !input || run || needsNewRound) return
    const nextCompleted = new Set(completed)
    if (checked) nextCompleted.add(id)
    else nextCompleted.delete(id)
    setSnapshot({ ...snapshot, committed: input, completed: Array.from(nextCompleted) })
    if (nextCompleted.size === count) setBreakPending(false)
  }

  function useNewTiming() {
    if (!snapshot || !input || run) return
    setSnapshot({ ...snapshot, committed: input, completed: [] })
    setBreakPending(false)
    setAnnouncement('The new timing is ready.')
    focusAction()
  }

  function download() {
    if (!input) return
    try {
      const blob = new Blob(['\uFEFF', plannerCsv(input, Array.from(completed))], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'pomodoro-plan.csv'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setFeedback('')
    } catch {
      setFeedback('The download could not start. Try again or print the plan.')
    }
  }

  function chooseVersion(keep: boolean) {
    const result = resolveConflict(keep)
    if (result === 'loaded') {
      setCustomOpen(false)
      setBreakPending(false)
      setFeedback('')
      setAnnouncement('Loaded the plan saved in the other tab.')
    } else if (result === 'kept') {
      setFeedback('')
    } else {
      setFeedback(result === 'missing' ? 'That plan is unavailable. You can keep this tab’s plan.' : 'Browser storage is unavailable.')
    }
  }

  const fieldProps = (field: TimingField) => ({
    value: draft?.[field] ?? String(template[field]),
    onChange: (event: ChangeEvent<HTMLInputElement>) => updateDraft({ [field]: event.target.value.slice(0, 64) }),
    'aria-invalid': Boolean(errors[field]),
    'aria-describedby': errors[field] ? `calculator-${field}-error` : undefined,
    type: 'number', inputMode: 'numeric' as const, step: 1,
  })
  const fieldError = (field: TimingField) => errors[field] && <span id={`calculator-${field}-error`} className={styles.error}>{errors[field]}</span>
  const breakdown = calculation && [
    { label: 'Focus', minutes: calculation.focusMinutes, kind: 'focus' },
    { label: 'Breaks', minutes: calculation.breakMinutes, kind: 'break' },
    { label: 'Spare', minutes: calculation.unusedMinutes, kind: 'spare' },
  ]

  return <section id="study-planner" data-mode="calculator" className={styles.calculator} aria-label="Pomodoro plan and timer">
    <div className={styles.workbench}>
      <fieldset className={styles.settings} disabled={!snapshot || Boolean(run)}>
        <legend className="sr-only">Plan settings</legend>
        <div>
          <div className={styles.budgetLabel}>
            <label htmlFor="calculator-budget">Time available</label>
            <span id="calculator-budget-hint">including breaks</span>
          </div>
          <div className={styles.budgetField}>
            <input id="calculator-budget" ref={budgetInput} min={15} max={480} {...fieldProps('availableMinutes')}
              aria-label="Time available in minutes" aria-describedby={errors.availableMinutes ? 'calculator-budget-hint calculator-availableMinutes-error' : 'calculator-budget-hint'} />
            <span aria-hidden="true">min</span>
          </div>
          {fieldError('availableMinutes')}
          <div className={styles.budgets} role="group" aria-label="Quick time choices">
            {budgets.map(minutes => <button type="button" key={minutes} aria-pressed={timing.availableMinutes === minutes} onClick={() => updateDraft({ availableMinutes: String(minutes) })}>{formatMinutes(minutes)}</button>)}
          </div>
        </div>
        <fieldset className={styles.rhythm}>
          <legend>Focus / break <span>in minutes</span></legend>
          <div className={styles.rhythms}>
            {rhythms.map(option => <button type="button" key={option.name} aria-pressed={!showCustom && rhythm === option} onClick={() => {
              setCustomOpen(false)
              updateDraft({ workMinutes: String(option.work), breakMinutes: String(option.rest) })
            }}><strong>{option.work} / {option.rest}</strong><span>{option.name}</span></button>)}
            <button type="button" aria-pressed={showCustom} onClick={() => setCustomOpen(true)}>Custom</button>
          </div>
          {showCustom && <div className={styles.customFields}>
            <label>Focus minutes<input min={5} max={90} {...fieldProps('workMinutes')} />{fieldError('workMinutes')}</label>
            <label>Break minutes<input min={0} max={30} {...fieldProps('breakMinutes')} />{fieldError('breakMinutes')}</label>
          </div>}
        </fieldset>
        {run && <p className={styles.lockNote}>Stop the timer to edit your plan.</p>}
      </fieldset>
      <div className={styles.result}>
        <div className={styles.resultHeading} aria-live="polite" aria-atomic="true">
          <h2>{calculation ? <><strong>{count}</strong> {count === 1 ? 'Pomodoro' : 'Pomodoros'}</> : 'Your focus plan'}</h2>
          {calculation && <p>{formatMinutes(calculation.totalMinutes)} planned</p>}
        </div>
        {breakdown && <>
          <div className={styles.timeBar} aria-hidden="true">
            {breakdown.map(({ kind, minutes }) => minutes > 0 && <span key={kind} data-kind={kind} style={{ flexGrow: minutes }} />)}
          </div>
          <dl className={styles.breakdown}>
            {breakdown.map(({ label, kind, minutes }) => <div key={kind} data-kind={kind}><dt>{label}</dt><dd>{formatMinutes(minutes)}</dd></div>)}
          </dl>
        </>}
        {needsNewRound && <div className={styles.notice}>
          <p>Starting with the new timing clears your previous checkmarks.</p>
          <button type="button" className={styles.textButton} onClick={restoreTiming}>Restore previous timing</button>
        </div>}
        {count > 0 ? <div ref={station} className={styles.station} data-phase={run?.phase}>
          <p className={styles.sessionStatus}>
            {run?.phase === 'break' ? 'Break' : run?.phase === 'focus' ? `Focus ${run.index + 1} of ${count}`
              : allDone ? <><Check size={17} aria-hidden="true" />Round complete</>
                : takingBreak ? <><Check size={17} aria-hidden="true" />Focus complete</>
                  : `Session ${Math.max(0, nextIndex) + 1} of ${count}`}
          </p>
          {taskName && run?.phase !== 'break' && <p className={styles.taskName}>{taskName}</p>}
          {run ? <Countdown run={run} minutes={run.phase === 'break' ? timing.breakMinutes : run.session.minutes} action={action} onFinish={finishInterval} onStop={stopInterval} /> :
            <div className={styles.timerActions}>
              <button ref={action} type="button" className={styles.primary} disabled={!snapshot} onClick={() => {
                if (takingBreak) startBreak()
                else startFocus(allDone ? 0 : nextIndex, allDone)
              }}>
                {takingBreak ? <Coffee size={18} aria-hidden="true" /> : allDone ? <RotateCcw size={17} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
                {takingBreak ? `Start ${timing.breakMinutes}-min break` : allDone ? 'Start a new round' : `Start ${timing.workMinutes}-min focus`}
              </button>
              {takingBreak && <button type="button" onClick={() => startFocus(nextIndex)}>Skip to focus <ArrowRight size={15} aria-hidden="true" /></button>}
            </div>}
        </div> : <p className={styles.notice}>{calculation ? `A ${timing.workMinutes}-minute focus session needs more time. Increase your time budget or shorten the focus interval.` : 'Enter a valid duration to see what fits.'}</p>}
        {calculation && <details className={styles.details}>
          <summary><span>Plan details</span>{count > 0 && <span className={styles.doneCount}>{completedCount} / {count} done</span>}<ChevronDown size={17} aria-hidden="true" /></summary>
          {taskName && <p className={styles.printTask}>{taskName}</p>}
          <label className={styles.taskField}>
            Task name <span>optional</span>
            <input maxLength={120} value={task} disabled={!snapshot || Boolean(run)} placeholder="e.g. Read chapter 3"
              onCompositionStart={() => { composing.current = true }} onCompositionEnd={() => { composing.current = false; retrySaving() }}
              onChange={event => updateDraft({ topics: [{ ...template.topics[0], sessions: '1', name: event.target.value }] })} />
          </label>
          {needsNewRound && count > 0 && <button type="button" className={styles.adoptTiming} onClick={useNewTiming}>Use new timing and clear checkmarks</button>}
          {sessions.length > 0 && <ol className={styles.sessions} aria-label="Session checklist">
            {sessions.map((session, index) => {
              const checked = completed.has(session.id)
              return <li key={session.id} data-done={checked}>
                <div className={styles.sessionRow}>
                  <label><input type="checkbox" checked={checked} disabled={Boolean(run) || needsNewRound} onChange={event => checkSession(session.id, event.target.checked)} /> <span>Focus {index + 1}</span></label>
                  <span>{session.minutes} min</span>
                  <button type="button" aria-label={`Start focus session ${index + 1}`} disabled={checked || Boolean(run) || needsNewRound} onClick={() => startFocus(index)}><Play size={15} aria-hidden="true" /></button>
                </div>
                {index < count - 1 && timing.breakMinutes > 0 && <p className={styles.breakRow}><Coffee size={13} aria-hidden="true" />{timing.breakMinutes} min break</p>}
              </li>
            })}
          </ol>}
          <div className={styles.exportActions}>
            <button type="button" disabled={!input} onClick={download}><Download size={16} aria-hidden="true" />CSV</button>
            <button type="button" disabled={!input} onClick={() => window.print()}><Printer size={16} aria-hidden="true" />Print plan</button>
          </div>
          {storage === 'saved' && <p className={styles.saveNote}>Your settings and progress are saved in this browser.</p>}
        </details>}
      </div>
    </div>
    <p role="status" className="sr-only">{announcement}</p>
    {(storage === 'conflict' || storage === 'error' || restoration === 'invalid' || feedback) && <div className={styles.storageNotice}>
      {storage === 'conflict' && <><p role="status">The plan changed in another tab. Choose which version to use.</p><div>
        <button type="button" disabled={Boolean(run)} onClick={() => chooseVersion(false)}>Load other version</button>
        <button type="button" disabled={Boolean(run)} onClick={() => chooseVersion(true)}>Keep this version</button>
      </div></>}
      {storage === 'error' && <><p role="status">Your progress could not be saved in this browser.</p><button type="button" onClick={retrySaving}>Retry saving</button></>}
      {restoration === 'invalid' && <p role="status">The saved plan could not be read. The calculator opened with default settings.</p>}
      {feedback && <p role="status">{feedback}</p>}
    </div>}
    <UnsavedChangesGuard dirty={guardLeaving} className={shared.leaveDialog} onDiscard={() => setLeaveAllowed(true)} copy={{
      title: run ? 'Leave this interval?' : 'Leave without saving?',
      message: run ? 'Leaving resets the timer. Completed sessions stay saved if browser storage is available.' : 'Your recent changes are only in this tab. Stay to retry saving or download your plan.',
      keep: 'Stay here', discard: 'Leave page',
    }} />
  </section>
}
