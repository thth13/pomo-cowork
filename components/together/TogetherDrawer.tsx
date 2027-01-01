'use client'

import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react'
import { HeartHandshake, UsersRound, X } from 'lucide-react'
import { recordFocusFriendsClick } from '@/lib/workspaceActivityClient'
import { useAuthStore } from '@/store/useAuthStore'
import { copy as friendsCopy } from '../friends/friends'
import { groupCopy } from '../groups/copy'
import { useI18n } from '../I18nProvider'
import type { Drawer, DrawerTab } from './useDrawer'
import styles from './TogetherDrawer.module.css'

// Long enough to pass over the tab on the way to something else, or to cut a corner on the way out.
const OPEN_DELAY = 130
const CLOSE_DELAY = 400

export type DrawerSection = {
  panel: ReactNode
  /** Something waits for an answer. */
  count?: number
  /** A short state worth seeing without opening, such as the time of the next session. */
  note?: string
  /** The same state in words. */
  status?: string
  live?: boolean
}

/** The tab at the edge of the home page, with Focus Friends and group sessions behind it. */
export default function TogetherDrawer({ drawer, friends, groups }: {
  drawer: Drawer
  friends: DrawerSection
  groups: DrawerSection
}) {
  const { language, t: common } = useI18n()
  const { state, show, peek, close } = drawer
  const root = useRef<HTMLElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const tabs = useRef<Partial<Record<DrawerTab, HTMLButtonElement | null>>>({})
  const timer = useRef<number>()
  const sections = [
    { id: 'friends' as const, label: friendsCopy[language].friends, title: friendsCopy[language].tryFriends, icon: HeartHandshake, ...friends },
    { id: 'groups' as const, label: groupCopy[language].tab, title: groupCopy[language].title, icon: UsersRound, ...groups },
  ]
  const current = sections.find(section => section.id === state?.tab)
  const pinned = !!state?.pinned

  const later = (action: () => void, delay: number) => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(action, delay)
  }
  const keep = () => window.clearTimeout(timer.current)
  useEffect(() => keep, [])

  const pin = (tab: DrawerTab) => {
    keep()
    if (tab === 'friends' && !(pinned && state?.tab === tab)) recordFocusFriendsClick(useAuthStore.getState().token)
    show(tab)
  }
  const dismiss = () => {
    keep()
    const tab = state?.tab
    if (tab && panel.current?.contains(document.activeElement)) tabs.current[tab]?.focus({ preventScroll: true })
    close()
  }

  useEffect(() => {
    if (!pinned) return
    const outside = (event: globalThis.PointerEvent) => {
      const target = event.target as Element
      // Dialogs opened from here, and messages above the page, belong to what the person is doing.
      if (!root.current?.contains(target) && !target.closest?.('dialog, [role="dialog"], [role="alertdialog"]')) close()
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [pinned, close])

  useEffect(() => {
    if (!state) return
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return
      dismiss()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  })

  const hover = (action: () => void, delay: number) => (event: PointerEvent) => {
    // A tap also enters and leaves. Only a real pointer can hover.
    if (event.pointerType === 'mouse' || event.pointerType === 'pen') later(action, delay)
  }

  return <aside ref={root} className={styles.drawer} data-together-drawer data-open={!!state || undefined} data-no-translate lang={language}
    aria-label={groupCopy[language].together}
    onPointerEnter={keep}
    onPointerLeave={hover(() => { if (!state?.pinned) dismiss() }, CLOSE_DELAY)}>
    <div className={styles.tongue}>
      {sections.map(({ id, label, title, icon: Icon, count, note, status, live }) => <button type="button" key={id}
        ref={element => { tabs.current[id] = element }}
        aria-expanded={current?.id === id} aria-controls="together-panel"
        aria-label={[title, status].filter(Boolean).join('. ')}
        onPointerEnter={hover(() => peek(id), OPEN_DELAY)}
        onClick={() => pinned && current?.id === id ? dismiss() : pin(id)}>
        <span className={styles.icon}>
          <Icon size={17} strokeWidth={1.7} aria-hidden="true" />
          {count ? <b aria-hidden="true">{count}</b> : live ? <i aria-hidden="true" /> : null}
        </span>
        <span className={styles.label}>{label}{note && <small>{note}</small>}</span>
      </button>)}
    </div>
    <div id="together-panel" ref={panel} className={styles.panel} role="region" aria-label={current?.title} hidden={!current}
      onPointerDown={() => { if (current && !pinned) pin(current.id) }}
      onFocus={() => { if (current && !pinned) pin(current.id) }}>
      {current && <>
        <header>
          <h2>{current.title}</h2>
          <button type="button" onClick={dismiss} aria-label={common.common.close} title={common.common.close}><X size={17} aria-hidden="true" /></button>
        </header>
        {current.panel}
      </>}
    </div>
  </aside>
}
