'use client'

import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { JSONContent } from '@tiptap/react'
import { Check, FileText, Search, Trash2 } from 'lucide-react'
import type { NotesCopy } from '@/lib/i18n/notes'
import type { WorkspaceNote } from '@/lib/notes'

export function noteLabel(notes: WorkspaceNote[], index: number, copy: NotesCopy) {
  return notes[index].title.trim() || (notes.length > 1 ? `${copy.untitled} ${index + 1}` : copy.untitled)
}

// Keep adjacent styled text together, but separate lines and list items.
function noteText(node: JSONContent): string {
  if (node.type === 'text') return node.text ?? ''
  if (node.type === 'hardBreak') return ' '
  const inline = node.type === 'paragraph' || node.type === 'heading' || node.type === 'codeBlock'
  return node.content?.map(noteText).join(inline ? '' : ' ') ?? ''
}

function excerpt(text: string, match: number, length: number) {
  if (!length || match < 0) return text.slice(0, 120)
  const start = Math.max(0, match - 12)
  return <>
    {start > 0 && '…'}{text.slice(start, match)}
    <mark>{text.slice(match, match + length)}</mark>
    {text.slice(match + length, match + length + 120)}
  </>
}

interface NoteListProps {
  notes: WorkspaceNote[]
  activeId: string
  copy: NotesCopy
  onSelect: (id: string) => void
  onRemove: (id: string) => void
}

export default function WorkspaceNoteList({ notes, activeId, copy, onSelect, onRemove }: NoteListProps) {
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  // The search index exists only while browsing, never on editor keystrokes.
  const entries = useMemo(() => notes.map((note, index) => {
    const title = noteLabel(notes, index, copy)
    const body = noteText(note.content).replace(/\s+/g, ' ').trim()
    return { id: note.id, title, body, searchTitle: title.toLowerCase(), searchBody: body.toLowerCase() }
  }), [notes, copy])
  const term = query.trim().toLowerCase()
  const results = entries.map(({ id, title, body, searchTitle, searchBody }) => ({
    id, title, body, titleMatch: searchTitle.indexOf(term), bodyMatch: searchBody.indexOf(term),
  })).filter(entry => entry.titleMatch >= 0 || entry.bodyMatch >= 0)

  useLayoutEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) searchRef.current?.focus({ preventScroll: true })
  }, [])

  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    if (term) list.scrollTop = 0
    else {
      const current = list.querySelector<HTMLElement>('[aria-current="true"]')
      if (current) list.scrollTop = current.offsetTop - (list.clientHeight - current.offsetHeight) / 2
    }
  }, [term, activeId])

  const focusResult = (index: number) => {
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('.notes-open')
    if (index < 0 || !buttons?.length) searchRef.current?.focus()
    else buttons[Math.min(index, buttons.length - 1)].focus()
  }

  return <section className="notes-browser" id="notes-browser" aria-label={copy.allNotes}>
    <label className="notes-search">
      <Search size={16} aria-hidden="true" />
      <input ref={searchRef} type="search" aria-label={copy.search} placeholder={copy.search} autoComplete="off"
        value={query} onChange={event => setQuery(event.target.value)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || !results.length) return
          if (event.key === 'Enter') onSelect(term ? results[0].id : activeId)
          else if (event.key === 'ArrowDown') focusResult(0)
          else if (event.key === 'ArrowUp') focusResult(results.length - 1)
          else return
          event.preventDefault()
        }} />
      {term && <span role="status">{results.length} / {notes.length}</span>}
    </label>
    <ul ref={listRef} className="notes-results">
      {results.map(({ id, title, body, titleMatch, bodyMatch }, index) => {
        const current = activeId === id
        const Icon = current ? Check : FileText
        return <li key={id} data-current={current}>
          <button className="notes-open" type="button" aria-current={current || undefined} title={title}
            onClick={() => onSelect(id)} onKeyDown={event => {
              if (event.key === 'ArrowDown') focusResult(index + 1)
              else if (event.key === 'ArrowUp') focusResult(index - 1)
              else if (event.key === 'Home') focusResult(0)
              else if (event.key === 'End') focusResult(results.length - 1)
              else return
              event.preventDefault()
            }}>
            <Icon size={16} aria-hidden="true" />
            <span>
              <strong>{excerpt(title, titleMatch, term.length)}</strong>
              <small>{body ? excerpt(body, bodyMatch, term.length) : copy.blank}</small>
            </span>
          </button>
          <button className="notes-remove" type="button" aria-label={`${copy.remove}: ${title}`} title={copy.remove}
            onClick={() => {
              onRemove(id)
              requestAnimationFrame(() => focusResult(index))
            }}><Trash2 size={15} aria-hidden="true" /></button>
        </li>
      })}
    </ul>
    {!results.length && <p className="notes-no-matches" role="status">{copy.noMatches}</p>}
  </section>
}
