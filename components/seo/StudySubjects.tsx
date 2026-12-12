import { useRef, useState } from 'react'
import { Check, ChevronDown, Library, LockKeyhole, Plus, X } from 'lucide-react'
import { localTimerConfig } from '@/lib/localTimerConfig'
import { newSubject, useTimerScene } from '@/store/useTimerScene'
import styles from './LocalStudyTimer.module.css'

export default function StudySubjects({ locked, unassigned }: { locked: boolean; unassigned: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState('')
  const subjects = useTimerScene(state => state.subjects)
  const active = useTimerScene(state => state.active)
  const name = draft.trim().replace(/\s+/g, ' ')
  const match = subjects.findIndex(item => item.name.toLowerCase() === name.toLowerCase())
  const current = subjects[active]

  function choose(index: number) {
    if (locked) return
    useTimerScene.setState({
      active: index,
      subjects: index === subjects.length ? [...subjects, newSubject(name)] : subjects,
    })
    setDraft('')
  }

  function updateNote(note: string) {
    useTimerScene.setState(state => ({
      subjects: state.subjects.map((item, index) => index === active ? { ...item, note } : item),
    }))
  }

  return <>
    <button type="button" className="sunset-detail" aria-haspopup="dialog"
      title={unassigned ? 'No subject for this session' : current.name}
      onClick={() => { setDraft(''); dialog.current?.showModal() }}>
      <Library size={16} aria-hidden="true" />
      <span>Subject</span>
      <strong dir="auto">{unassigned ? 'Unassigned' : current.name}</strong>
      {!unassigned && current.minutes > 0 && <small>{current.minutes} min</small>}
      <ChevronDown size={15} aria-hidden="true" />
    </button>
    <dialog className="sunset-settings sunset-subjects" ref={dialog} aria-labelledby="subjects-title">
      <div className="sunset-settings-heading">
        <h2 id="subjects-title">Study subjects</h2>
        <button type="button" className="sunset-icon" aria-label="Close subjects" onClick={() => dialog.current?.close()}><X size={19} /></button>
      </div>
      <p>{unassigned ? 'This session has no subject. Choose one after it ends.'
        : locked ? 'Finish or reset this session to switch subjects.'
          : 'Pick a subject to track study minutes. Switching subjects keeps your selected task.'}</p>
      <div className="sunset-list" role="group" aria-label="Study subjects">
        {subjects.map((subject, index) => <button key={subject.name} type="button" disabled={locked}
          aria-pressed={!unassigned && active === index} onClick={() => choose(index)}>
          <span dir="auto">{subject.name}</span>
          <small>{subject.sessions} {subject.sessions === 1 ? 'session' : 'sessions'} · {subject.minutes} min</small>
          {!unassigned && active === index && <Check size={16} aria-hidden="true" />}
        </button>)}
      </div>
      {!locked && <form onSubmit={event => {
        event.preventDefault()
        if (name) choose(match < 0 ? subjects.length : match)
      }}>
        <input aria-label="New subject" placeholder="New subject" maxLength={36} value={draft} onChange={event => setDraft(event.target.value)} />
        <button type="submit" disabled={!name}>{match < 0 ? <><Plus size={16} aria-hidden="true" />Add</> : 'Select'}</button>
      </form>}
      {!unassigned && <label className="sunset-note">
        <span><LockKeyhole size={14} aria-hidden="true" />{localTimerConfig.pastel.prompt} · <bdi>{current.name}</bdi></span>
        <input maxLength={120} placeholder={localTimerConfig.pastel.placeholder} value={current.note} onChange={event => updateNote(event.target.value)} />
      </label>}
      <p className={styles.localNote}>Only full study intervals count. Subjects, notes and totals stay in this tab until you reload.</p>
      <button type="button" className={styles.primary} onClick={() => dialog.current?.close()}>Done</button>
    </dialog>
  </>
}
