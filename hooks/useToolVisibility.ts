'use client'

import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { useFocusPreferencesStore } from '@/store/useFocusPreferencesStore'

const STORAGE_KEY = 'pomo:tools:hidden:v1'

function readHiddenTools(): string[] {
  const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []
}

export function useToolVisibility() {
  const [hiddenTools, setHiddenTools] = useState<string[]>([])
  const [storageUnavailable, setStorageUnavailable] = useState(false)

  useEffect(() => {
    function restore() {
      try {
        setHiddenTools(readHiddenTools())
        setStorageUnavailable(false)
      } catch {
        // Keep the current layout if browser storage cannot be read.
      }
    }
    restore()
    function sync(event: StorageEvent) {
      if (event.key === STORAGE_KEY || event.key === null) restore()
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function setToolVisible(id: string, visible: boolean) {
    let saved = hiddenTools
    if (!storageUnavailable) {
      try { saved = readHiddenTools() } catch { /* Use the current layout. */ }
    }
    const next = saved.filter(tool => tool !== id)
    if (!visible) next.push(id)
    setHiddenTools(next)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      setStorageUnavailable(false)
    } catch {
      setStorageUnavailable(true)
    }
  }

  return { hiddenTools, setToolVisible, storageUnavailable }
}

const PANEL_STORAGE_KEY = 'pomo:tools:panel-visible:v1'

export type ToolPanelPosition = 'left' | 'right' | 'top' | 'bottom'

type PanelLayout = { visible: boolean; position: ToolPanelPosition }

function readPanelLayout(): PanelLayout {
  // Earlier versions stored the visibility boolean by itself.
  const saved = JSON.parse(localStorage.getItem(PANEL_STORAGE_KEY) ?? 'true')
  return {
    visible: saved !== false && saved?.visible !== false,
    position: saved?.position === 'right' || saved?.position === 'top' || saved?.position === 'bottom' ? saved.position : 'left',
  }
}

const usePanelStore = create<PanelLayout & {
  hydrated: boolean
  storageUnavailable: boolean
  setVisible: (visible: boolean) => void
  setPosition: (position: ToolPanelPosition) => void
}>((set, get) => {
  function update(change: Partial<PanelLayout>) {
    const { visible, position, storageUnavailable } = get()
    let previous = { visible, position }
    if (!storageUnavailable) {
      try { previous = readPanelLayout() } catch { /* Keep the current layout. */ }
    }
    const next = { ...previous, ...change }
    try {
      localStorage.setItem(PANEL_STORAGE_KEY, JSON.stringify(next))
      set({ ...next, storageUnavailable: false })
    } catch {
      set({ ...next, storageUnavailable: true })
    }
  }
  return {
    visible: true, position: 'left', hydrated: false, storageUnavailable: false,
    setVisible: visible => update({ visible }),
    setPosition: position => update({ position }),
  }
})

export function useToolPanelVisibility() {
  const panel = usePanelStore()
  const accountBacked = useFocusPreferencesStore(state => state.accountBacked)
  const hideToolsPanel = useFocusPreferencesStore(state => state.hideToolsPanel)
  const syncStatus = useFocusPreferencesStore(state => state.syncStatus)
  const update = useFocusPreferencesStore(state => state.update)
  const hydrated = useFocusPreferencesStore(state => state.hydrated)
  useEffect(() => {
    useFocusPreferencesStore.getState().hydrate()
    function restore() {
      try {
        usePanelStore.setState({ ...readPanelLayout(), storageUnavailable: false })
      } catch {
        usePanelStore.setState({ storageUnavailable: true })
      }
    }
    // A failed write still applies when navigating between Settings and the workspace.
    if (!usePanelStore.getState().storageUnavailable) restore()
    usePanelStore.setState({ hydrated: true })
    function sync(event: StorageEvent) {
      if (event.key === PANEL_STORAGE_KEY || event.key === null) restore()
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  return {
    ...panel,
    visible: accountBacked ? !hideToolsPanel : panel.visible,
    visibilityBusy: !hydrated || !panel.hydrated || syncStatus === 'loading' || syncStatus === 'saving',
    setVisible(visible: boolean) {
      if (accountBacked) void update({ hideToolsPanel: !visible })
      else panel.setVisible(visible)
    },
  }
}
