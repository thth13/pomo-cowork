'use client'

import { useCallback, useMemo, useState } from 'react'

export type DrawerTab = 'friends' | 'groups'
/** peek: shown while the pointer is on it. pinned: stays until it is closed. */
export type DrawerState = { tab: DrawerTab; pinned: boolean } | null

export function useDrawer() {
  const [state, setState] = useState<DrawerState>(null)
  const show = useCallback((tab: DrawerTab) => setState({ tab, pinned: true }), [])
  /** Hovering never replaces something the person has pinned. */
  const peek = useCallback((tab: DrawerTab) => setState(current => current?.pinned ? current : { tab, pinned: false }), [])
  const close = useCallback((tab?: DrawerTab) => setState(current => tab && current?.tab !== tab ? current : null), [])
  return useMemo(() => ({ state, show, peek, close }), [state, show, peek, close])
}
export type Drawer = ReturnType<typeof useDrawer>
