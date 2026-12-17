'use client'

import { useState } from 'react'
import { ArrowRight, BookOpen, Download, Pause, PencilLine, Play, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { useLocalStudyTimer } from '@/hooks/useLocalStudyTimer'
import { practiceTimerConfig } from '@/lib/practiceTimerConfig'
import s from './BlurtingDesk.module.css'

const { stages } = practiceTimerConfig.blurt
const prompts = [
  'Close your notes. Write down everything you remember.',
  'Open your notes. Compare your answer and record the gaps.',
  'Close your notes again. Explain one missing idea from memory.',
]
const headings = ['From memory', 'Gaps & corrections', 'Second attempt']
const placeholders = ['Start with a fact, a phrase or a question…', 'What did you miss or mix up?', 'Explain it again in your own words…']
const defaults = stages.map(stage => stage.minutes)

function clock(seconds: number) {
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60]
  return (seconds >= 3600 ? Math.floor(seconds / 3600) + ':' : '') + parts.map(n => String(n).padStart(2, '0')).join(':')
}

export default function BlurtingDesk() {
  const [index, setIndex] = useState(0)
  const [plan, setPlan] = useState(defaults)
  const [editing, setEditing] = useState(false)
  const [topic, setTopic] = useState('')
  const [notes, setNotes] = useState(() => stages.map(() => ''))
  const timer = useLocalStudyTimer(defaults[0] * 60)
  const running = timer.status === 'running'
  const paused = timer.status === 'paused'
  const done = timer.status === 'finished'
  const complete = done && index === stages.length - 1
  const stage = stages[index]
  const duration = plan[index] * 60
  const hasNotes = notes.some(note => note.trim()) || !!topic.trim()
  const select = (next: number) => {
    setIndex(next)
    timer.reset(plan[next] * 60)
  }
  const newRound = () => {
    if (hasNotes && !window.confirm('Clear the topic and all three answers? Download your notes first if you want to keep them.')) return
    setNotes(stages.map(() => ''))
    setTopic('')
    select(0)
  }
  const download = () => {
    const content = [topic || 'Blurting session', ...notes.map((note, i) => headings[i] + '\n' + note)].join('\n\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
    link.download = 'blurting-notes.txt'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  return <section id="focus-timer" aria-label="Blurting timer and notebook" className={s.desk} data-step={index}>
    <div className={s.panel}>
      <div className={s.stages} role="group" aria-label="Session stages">
        {stages.map(({ label }, i) => <button key={label} type="button" aria-pressed={index === i}
          disabled={running || paused || editing} onClick={() => select(i)}>
          {label}<small>{plan[i]} min</small>
        </button>)}
      </div>
      {editing ? <form className={s.settings} onSubmit={event => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        const values = stages.map(({ label }) => Number(data.get(label)))
        setPlan(values)
        timer.reset(values[index] * 60)
        setEditing(false)
      }}>
        <h2>Session length</h2>
        <p>1–180 minutes per stage</p>
        {stages.map(({ label }, i) => <label key={label}>{label}
          <input name={label} type="number" min="1" max="180" required defaultValue={plan[i]} /> min
        </label>)}
        <div className={s.actions}><button type="button" onClick={() => setEditing(false)}>Cancel</button><button className={s.primary}>Apply</button></div>
      </form> : <>
        <div className={s.dial}>
          <svg viewBox="0 0 240 240" aria-hidden="true">
            <circle cx="120" cy="120" r="115" stroke="#ffffff25" />
            <circle cx="120" cy="120" r="115" stroke="currentColor" pathLength="100" strokeDasharray="100" strokeDashoffset={100 * (1 - timer.seconds / duration)} />
            <circle cx="120" cy="120" r="102" stroke="#ffffff60" strokeWidth="5" pathLength="60" strokeDasharray=".12 .88" />
          </svg>
          <span>{stage.label}</span>
          <strong role="timer" className={timer.seconds >= 3600 ? s.long : undefined}>{clock(timer.seconds)}</strong>
          <small role="status">{done ? stage.label + ' complete' : paused ? 'Paused' : 'Step ' + (index + 1) + ' of 3'}</small>
        </div>
        <p className={s.prompt}>{complete ? 'Compare your attempts and download your notes before starting again.' : done ? 'Ready for ' + stages[index + 1].label + '? Your writing will stay in the notebook.' : prompts[index]}</p>
        <div className={s.actions}>
          <button type="button" title="Reset stage" aria-label="Reset stage" onClick={() => timer.reset(duration)}><RotateCcw size={18} /></button>
          <button type="button" className={s.primary} onClick={done ? complete ? newRound : () => select(index + 1) : running ? timer.pause : timer.start}>
            {done ? <ArrowRight size={17} /> : running ? <Pause size={16} /> : <Play size={15} fill="currentColor" />}
            {done ? complete ? 'New round' : 'Next · ' + stages[index + 1].label : running ? 'Pause' : paused ? 'Resume' : 'Start ' + stage.label.toLowerCase()}
          </button>
          <button type="button" title="Edit minutes" aria-label="Edit minutes" disabled={running || paused} onClick={() => setEditing(true)}><SlidersHorizontal size={18} /></button>
        </div>
        {running || paused ? <button type="button" onClick={timer.finish}>Finish stage early <ArrowRight size={14} /></button> :
          <small>{plan.reduce((sum, n) => sum + n, 0)} min round · Manual transitions</small>}
      </>}
      <noscript>Enable JavaScript to start the timer.</noscript>
    </div>
    <div className={s.paper}>
      <label className={s.topic}><BookOpen size={22} /><input value={topic} onChange={e => setTopic(e.target.value)} aria-label="Study topic" placeholder="What are you studying?" /></label>
      {index > 0 && (index === 1 || complete) && <div className={s.previous}>
        {notes.slice(0, index).map((note, i) => <div key={i}><b>{headings[i]}</b><p>{note || 'No notes on this page.'}</p></div>)}
      </div>}
      <label className={s.label} htmlFor="blurt-answer"><PencilLine size={17} />{headings[index]}</label>
      <textarea key={index} id="blurt-answer" placeholder={placeholders[index]} value={notes[index]}
        onChange={e => setNotes(notes.map((note, i) => i === index ? e.target.value : note))} />
      <div className={s.tools}>
        <button type="button" disabled={!hasNotes} onClick={download}><Download size={16} />Download notes</button>
        <button type="button" disabled={!hasNotes || running || paused || editing} onClick={newRound}>Clear all</button>
      </div>
      <small>Notes stay on this page until you reload or leave.</small>
    </div>
  </section>
}
