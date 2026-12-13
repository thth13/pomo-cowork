'use client'

import { useEffect, useMemo, useRef, useState, type MouseEvent, type Ref } from 'react'
import { createPortal } from 'react-dom'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import Placeholder from '@tiptap/extension-placeholder'
import {
  Bold, Italic, Strikethrough, Heading2, List, ListChecks, ListOrdered, Quote, Code2, Undo2, Redo2,
  Plus, Files, FileText, Check, AlertCircle, ChevronLeft, ChevronRight, ChevronDown, type LucideIcon,
} from 'lucide-react'
import { useI18n } from '@/components/I18nProvider'
import { PaywallModal } from '@/components/PaywallModal'
import WorkspaceNoteList, { noteLabel } from '@/components/WorkspaceNoteList'
import { notesCopy, type NotesCopy } from '@/lib/i18n/notes'
import { checklistProgress, emptyNote, FREE_NOTES_LIMIT, type WorkspaceNote } from '@/lib/notes'
import { NoteKeymap, splitNoteLines } from '@/lib/noteEditor'
import { hasActiveProAccess } from '@/lib/proAccess'
import { useWorkspaceNotes } from '@/hooks/useWorkspaceNotes'
import { premiumProfile, useAuthStore } from '@/store/useAuthStore'
import '@/app/workspace-notes.css'

interface NoteEditorProps {
  note: WorkspaceNote
  copy: NotesCopy
  titleRef: Ref<HTMLInputElement>
  onChange: (patch: Partial<WorkspaceNote>) => void
}

interface ToolbarAction {
  name: string
  icon: LucideIcon
  active?: boolean
  disabled?: boolean
  run: () => void
}

function NoteEditor({ note, copy, titleRef, onChange }: NoteEditorProps) {
  const copyRef = useRef(copy)
  copyRef.current = copy
  const changeRef = useRef(onChange)
  changeRef.current = onChange
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, link: false }),
      TaskList,
      TaskItem.configure({
        nested: true,
        a11y: { checkboxLabel: node => node.firstChild?.textContent.trim() || copyRef.current.item },
      }),
      NoteKeymap,
      Placeholder.configure({ placeholder: () => copyRef.current.placeholder }),
    ],
    content: note.content,
    immediatelyRender: false,
    editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': copy.editor, spellcheck: 'true' } },
    onUpdate: ({ editor }) => changeRef.current({ content: editor.getJSON() }),
  })
  const state = useEditorState({ editor, selector: ({ editor }) => editor ? {
    bold: editor.isActive('bold'), italic: editor.isActive('italic'), strike: editor.isActive('strike'),
    heading: editor.isActive('heading'), bullet: editor.isActive('bulletList'), ordered: editor.isActive('orderedList'),
    checklist: editor.isActive('taskList'), quote: editor.isActive('blockquote'), code: editor.isActive('codeBlock'),
    undo: editor.can().undo(), redo: editor.can().redo(),
  } : null })

  useEffect(() => {
    if (editor && JSON.stringify(editor.getJSON()) !== JSON.stringify(note.content)) {
      editor.commands.setContent(note.content, { emitUpdate: false })
    }
  }, [editor, note.content])
  useEffect(() => {
    editor?.setOptions({ editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': copy.editor, spellcheck: 'true' } } })
  }, [editor, copy.editor])

  const lines = () => editor?.chain().focus().command(splitNoteLines)
  const groups: ToolbarAction[][] = [
    [
      { name: copy.heading, icon: Heading2, active: state?.heading, run: () => lines()?.toggleHeading({ level: 2 }).run() },
      { name: copy.bold, icon: Bold, active: state?.bold, run: () => editor?.chain().focus().toggleBold().run() },
      { name: copy.italic, icon: Italic, active: state?.italic, run: () => editor?.chain().focus().toggleItalic().run() },
      { name: copy.strike, icon: Strikethrough, active: state?.strike, run: () => editor?.chain().focus().toggleStrike().run() },
    ],
    [
      { name: copy.checklist, icon: ListChecks, active: state?.checklist, run: () => lines()?.toggleTaskList().run() },
      { name: copy.bullet, icon: List, active: state?.bullet, run: () => lines()?.toggleBulletList().run() },
      { name: copy.ordered, icon: ListOrdered, active: state?.ordered, run: () => lines()?.toggleOrderedList().run() },
    ],
    [
      { name: copy.quote, icon: Quote, active: state?.quote, run: () => lines()?.toggleBlockquote().run() },
      { name: copy.code, icon: Code2, active: state?.code, run: () => lines()?.toggleCodeBlock().run() },
    ],
    [
      { name: copy.undo, icon: Undo2, disabled: !state?.undo, run: () => editor?.chain().focus().undo().run() },
      { name: copy.redo, icon: Redo2, disabled: !state?.redo, run: () => editor?.chain().focus().redo().run() },
    ],
  ]
  return <>
    <div className="notes-toolbar" role="group" aria-label={copy.formatting}>
      {groups.map(group => <div className="notes-toolbar-group" key={group[0].name}>
        {group.map(({ name, icon: Icon, active, disabled, run }) => <button
          key={name} type="button" title={name} aria-label={name} aria-pressed={active}
          disabled={!editor || disabled} onMouseDown={event => event.preventDefault()} onClick={run}
        ><Icon size={16} strokeWidth={1.8} aria-hidden="true" /></button>)}
      </div>)}
    </div>
    <div className="notes-writing-scroll">
      <div className="notes-title-row">
        <input ref={titleRef} aria-label={copy.name} placeholder={copy.untitled} maxLength={160}
          value={note.title} onChange={event => onChange({ title: event.target.value })}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
            event.preventDefault()
            editor?.commands.focus('start')
          }} />
      </div>
      <EditorContent className="notes-editor" editor={editor} />
    </div>
  </>
}

export default function WorkspaceNotes({ owner }: { owner: string }) {
  const { language } = useI18n()
  const copy = notesCopy[language]
  const { notes, notesRef, ready, error, saving, dirty, commit, retry, saveCopies } = useWorkspaceNotes(owner)
  const [showPaywall, setShowPaywall] = useState(false)
  const [activeId, setActiveId] = useState('')
  const [browsing, setBrowsing] = useState(false)
  const [removed, setRemoved] = useState<{ note: WorkspaceNote; index: number } | null>(null)
  const paywallTrigger = useRef<HTMLButtonElement | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const pickerRef = useRef<HTMLButtonElement>(null)
  const createRef = useRef<HTMLButtonElement>(null)
  const activeIndex = Math.max(0, notes.findIndex(note => note.id === activeId))
  const active = notes[activeIndex]
  const label = active ? noteLabel(notes, activeIndex, copy) : ''
  const progress = useMemo(() => checklistProgress(active?.content), [active?.content])

  const canAdd = () => notesRef.current.length < FREE_NOTES_LIMIT || hasActiveProAccess(premiumProfile(useAuthStore.getState()))
  const openPaywall = (trigger: HTMLButtonElement) => {
    paywallTrigger.current = trigger
    setShowPaywall(true)
  }
  const update = (id: string, patch: Partial<WorkspaceNote>) => commit(notesRef.current.map(note => note.id === id ? { ...note, ...patch } : note))
  const select = (id: string) => {
    setActiveId(id)
    setBrowsing(false)
    requestAnimationFrame(() => pickerRef.current?.focus({ preventScroll: true }))
  }
  const step = (offset: number) => {
    const next = (activeIndex + offset + notes.length) % notes.length
    setActiveId(notes[next].id)
  }
  const remove = (id: string) => {
    const index = notesRef.current.findIndex(note => note.id === id)
    if (index < 0) return
    setRemoved({ note: notesRef.current[index], index })
    const next = notesRef.current.filter(note => note.id !== id)
    commit(next)
    if (active.id === id) setActiveId(next[Math.min(index, next.length - 1)]?.id ?? '')
    if (!next.length) {
      setBrowsing(false)
      requestAnimationFrame(() => createRef.current?.focus({ preventScroll: true }))
    }
  }
  const add = (event: MouseEvent<HTMLButtonElement>) => {
    if (!canAdd()) {
      openPaywall(event.currentTarget)
      return
    }
    const note = emptyNote()
    commit([...notesRef.current, note])
    setActiveId(note.id)
    setBrowsing(false)
    requestAnimationFrame(() => titleRef.current?.focus())
  }

  if (!ready) return <div className="workspace-notes notes-loading" data-no-translate role="status">
    {error ? <><p>{copy.loadError}</p><button type="button" onClick={retry}>{copy.retry}</button></> : copy.loading}
  </div>

  return <div className="workspace-notes" data-no-translate onKeyDown={event => {
    if (browsing && active && !showPaywall && event.key === 'Escape' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      event.stopPropagation()
      select(active.id)
    }
  }}>
    {active && <div className="notes-nav">
      <button ref={pickerRef} type="button" className="notes-picker" aria-expanded={browsing}
        aria-controls={browsing ? 'notes-browser' : undefined}
        aria-label={`${browsing ? copy.back : copy.allNotes}: ${label}`} title={browsing ? copy.back : copy.allNotes}
        onClick={() => setBrowsing(!browsing)} onKeyDown={event => {
          if (browsing) return
          if (event.key === 'ArrowDown') setBrowsing(true)
          else if (event.key === 'ArrowLeft') step(-1)
          else if (event.key === 'ArrowRight') step(1)
          else if (event.key === 'Home') setActiveId(notes[0].id)
          else if (event.key === 'End') setActiveId(notes[notes.length - 1].id)
          else return
          event.preventDefault()
        }}>
        <Files size={16} aria-hidden="true" />
        <span>{browsing ? `${copy.allNotes} (${notes.length})` : label}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {!browsing && notes.length > 1 && <div className="notes-pager">
        <button type="button" aria-label={copy.previous} title={copy.previous} onClick={() => step(-1)}><ChevronLeft size={16} aria-hidden="true" /></button>
        <span aria-live="polite" aria-atomic="true">{activeIndex + 1} / {notes.length}</span>
        <button type="button" aria-label={copy.next} title={copy.next} onClick={() => step(1)}><ChevronRight size={16} aria-hidden="true" /></button>
      </div>}
      <button type="button" className="notes-add" onClick={add} aria-label={copy.add} title={copy.add}><Plus size={18} aria-hidden="true" /></button>
    </div>}
    {error && <div className="notes-feedback" role="alert">
      {error === 'conflict' ? copy.conflict : error === 'limit' ? copy.limit : copy.error}
      <button type="button" disabled={saving} onClick={error === 'conflict' ? event => {
        const trigger = event.currentTarget
        void saveCopies(active?.id).then(id => {
          if (id === false) openPaywall(trigger)
          else if (id) select(id)
        })
      } : retry}>{error === 'conflict' ? copy.saveCopies : copy.retry}</button>
    </div>}
    {removed && <div className="notes-feedback" role="status">{copy.deleted}<button type="button" onClick={event => {
      if (!notesRef.current.some(note => note.id === removed.note.id)) {
        if (!canAdd()) {
          openPaywall(event.currentTarget)
          return
        }
        const next = [...notesRef.current]
        next.splice(Math.min(removed.index, next.length), 0, removed.note)
        commit(next)
      }
      select(removed.note.id)
      setRemoved(null)
    }}>{copy.restore}</button></div>}
    {browsing && active && <WorkspaceNoteList notes={notes} activeId={active.id} copy={copy} onSelect={select} onRemove={remove} />}
    {active ? <section className="notes-panel" hidden={browsing} aria-label={label}>
      <NoteEditor key={active.id} note={active} copy={copy} titleRef={titleRef} onChange={patch => update(active.id, patch)} />
    </section> : <div className="notes-empty"><FileText size={30} strokeWidth={1.2} aria-hidden="true" /><p>{copy.empty}</p><button ref={createRef} type="button" onClick={add}><Plus size={16} aria-hidden="true" />{copy.create}</button></div>}
    <footer className="notes-footer">
      {!browsing && progress.total > 0 && <div className="notes-progress">
        <progress aria-label={copy.progress} value={progress.checked} max={progress.total} />
        <span aria-hidden="true">{progress.checked} / {progress.total}</span>
      </div>}
      <span className="notes-status" role="status">
        {error ? <AlertCircle size={14} aria-hidden="true" /> : !dirty && !saving && <Check size={14} aria-hidden="true" />}
        {error ? copy.notSaved : saving ? copy.saving : dirty ? copy.unsaved : copy.saved}
      </span>
    </footer>
    {showPaywall && createPortal(<PaywallModal feature="notes" onClose={() => {
      setShowPaywall(false)
      requestAnimationFrame(() => paywallTrigger.current?.focus({ preventScroll: true }))
    }} />, document.body)}
  </div>
}
