'use client'

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { GripHorizontal, X } from 'lucide-react'
import { useI18n } from '@/components/I18nProvider'
import { ChristmasPanelGarland } from '@/components/ChristmasEffects'
import { gardenCopy } from '@/lib/i18n/garden'
import { placeWorkspaceWindow } from '@/lib/workspaceWindowPlacement'
import { recordOpenTool } from '@/lib/workspaceActivityClient'
import type { WorkspaceTool } from '@/lib/workspaceActivity'
import { useAuthStore } from '@/store/useAuthStore'

const resizeEdges = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'] as const
type ResizeEdge = (typeof resizeEdges)[number]

const FitWindowToContentContext = createContext<(() => void) | null>(null)

export function useFitWindowToContent() {
  return useContext(FitWindowToContentContext)
}

interface WindowGeometry {
  position: { x: number; y: number } | null
  size: { width: number; height: number } | null
  mobileOffset: number | null
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

interface WorkspaceWindowProps {
  id: string
  tool: WorkspaceTool
  title: string
  open: boolean
  layer: number
  onActivate: () => void
  onClose: () => void
  minimized?: { restore: () => void; label: string }
  children: ReactNode
  headerAction?: ReactNode
  variant?: 'default' | 'timer'
}

export default function WorkspaceWindow({ id, tool, title, open, layer, onActivate, onClose, minimized, children, headerAction, variant = 'default' }: WorkspaceWindowProps) {
  const windowRef = useRef<HTMLDivElement>(null)
  const handleRef = useRef<HTMLButtonElement>(null)
  const geometryRef = useRef<WindowGeometry>({ position: null, size: null, mobileOffset: null })
  const dragRef = useRef<{ pointerId: number; x: number; y: number; left: number; top: number } | null>(null)
  const resizeRef = useRef<{ pointerId: number; x: number; y: number; bounds: DOMRect; edge: ResizeEdge } | null>(null)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const { t, language } = useI18n()
  const storageKey = `pomo:window:${id}:v1`
  const [geometryLoaded, setGeometryLoaded] = useState(false)
  const pendingSave = useRef<number | null>(null)
  const token = useAuthStore(state => state.token)
  const authLoading = useAuthStore(state => state.isLoading)

  useEffect(() => {
    if (!open || authLoading) return
    let disposed = false
    let close: (() => void) | undefined
    // An immediately discarded React mount is not a window opening.
    queueMicrotask(() => { if (!disposed) close = recordOpenTool(tool, token) })
    return () => { disposed = true; close?.() }
  }, [open, tool, token, authLoading])

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      const saved = raw ? JSON.parse(raw) : null
      if (saved && isFiniteNumber(saved.position?.x) && isFiniteNumber(saved.position?.y)) {
        geometryRef.current.position = { x: saved.position.x, y: saved.position.y }
        if (isFiniteNumber(saved.size?.width) && isFiniteNumber(saved.size?.height) && saved.size.width > 0 && saved.size.height > 0) {
          geometryRef.current.size = { width: saved.size.width, height: saved.size.height }
          setSize({
            width: Math.min(Math.max(280, saved.size.width), Math.max(1, window.innerWidth - 16)),
            height: Math.min(Math.max(240, saved.size.height), Math.max(1, window.innerHeight - 16)),
          })
        }
      }
      if (isFiniteNumber(saved?.mobileOffset) && saved.mobileOffset >= 0) {
        geometryRef.current.mobileOffset = saved.mobileOffset
      }
    } catch {
      // Invalid or unavailable storage must not prevent using the windows.
    }
    setGeometryLoaded(true)
  }, [storageKey])

  const persistGeometry = useCallback(() => {
    if (pendingSave.current === null) return
    window.clearTimeout(pendingSave.current)
    pendingSave.current = null
    try {
      localStorage.setItem(storageKey, JSON.stringify(geometryRef.current))
    } catch {
      // Keep the current geometry in memory when browser storage is unavailable.
    }
  }, [storageKey])

  const saveGeometry = useCallback((changes: Partial<WindowGeometry>) => {
    Object.assign(geometryRef.current, changes)
    if (pendingSave.current !== null) window.clearTimeout(pendingSave.current)
    pendingSave.current = window.setTimeout(persistGeometry, 200)
  }, [persistGeometry])

  const fitToContent = useCallback(() => {
    setSize(null)
    saveGeometry({ size: null })
  }, [saveGeometry])

  useEffect(() => {
    window.addEventListener('pagehide', persistGeometry)
    return () => {
      window.removeEventListener('pagehide', persistGeometry)
      persistGeometry()
    }
  }, [persistGeometry])

  const applyPosition = (next: { x: number; y: number }) => {
    const panel = windowRef.current
    if (!panel) return
    // Siblings restored in the same commit must be able to measure this position.
    panel.style.left = `${next.x}px`
    panel.style.top = `${next.y}px`
  }

  const moveTo = (x: number, y: number) => {
    const panel = windowRef.current
    if (!panel) return
    const next = {
      x: Math.max(8, Math.min(x, window.innerWidth - panel.offsetWidth - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - panel.offsetHeight - 8)),
    }
    applyPosition(next)
    saveGeometry({ position: next })
  }

  const resizeFrom = (bounds: DOMRect, edge: ResizeEdge, dx: number, dy: number) => {
    let { left, top, right, bottom } = bounds
    // Keep the opposite edge stationary, including near viewport boundaries.
    const minWidth = Math.min(280, bounds.width)
    const minHeight = Math.min(240, bounds.height)
    if (edge.includes('w')) left = Math.max(8, Math.min(right - minWidth, left + dx))
    if (edge.includes('e')) right = Math.min(window.innerWidth - 8, Math.max(left + minWidth, right + dx))
    if (edge.includes('n')) top = Math.max(8, Math.min(bottom - minHeight, top + dy))
    if (edge.includes('s')) bottom = Math.min(window.innerHeight - 8, Math.max(top + minHeight, bottom + dy))
    const position = { x: left, y: top }
    const size = { width: right - left, height: bottom - top }
    applyPosition(position)
    setSize(size)
    saveGeometry({ position, size })
  }

  useLayoutEffect(() => {
    if (!open || !geometryLoaded) return
    const panel = windowRef.current
    if (!panel) return
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const fit = () => {
      const mobile = variant !== 'timer' && window.matchMedia('(max-width: 719px)').matches
      const rect = panel.getBoundingClientRect()
      const area = { left: 8, top: 8, right: window.innerWidth - 8, bottom: window.innerHeight - 8 }
      const { position, mobileOffset } = geometryRef.current
      if (mobile) {
        const style = getComputedStyle(panel)
        area.left = rect.left
        area.right = rect.right
        area.top = parseFloat(style.top)
        area.bottom = window.innerHeight - parseFloat(style.marginBottom)
      }
      let preferred = mobile && (mobileOffset !== null || position)
        ? { x: area.left, y: area.top + (mobileOffset ?? 0) }
        : position
      if (!preferred) {
        const dockElement = document.querySelector<HTMLElement>('.workspace-dock')
        const dock = dockElement?.getBoundingClientRect()
        const occupied = Array.from(document.querySelectorAll<HTMLElement>('.workspace-window[data-placed]:not([hidden]), .scene-coworking'))
          .filter(other => other !== panel && other.getClientRects().length)
          .map(other => other.getBoundingClientRect())
        if (dock?.width && dock.height) occupied.push(dock)
        let origin = { x: area.left, y: area.top }
        if (!mobile) {
          const side = dockElement?.dataset.position
          if (dock && (side === 'top' || side === 'bottom')) {
            origin = { x: dock.left, y: side === 'top' ? dock.bottom + 12 : dock.top - rect.height - 12 }
          } else if (dock && side === 'right') {
            origin = { x: dock.left - rect.width - 12, y: dock.top }
          } else {
            origin = { x: (dock?.right ?? 76) + 12, y: dock?.top ?? 96 }
          }
        }
        preferred = placeWorkspaceWindow(origin, rect.width, rect.height, area, occupied)
        saveGeometry({
          position: preferred,
          mobileOffset: mobile ? preferred.y - area.top : null,
        })
      }
      // Fit the displayed window to this viewport without changing the saved coordinates.
      const x = Math.max(area.left, Math.min(preferred.x, area.right - rect.width))
      const y = Math.max(area.top, Math.min(preferred.y, area.bottom - rect.height))
      if (mobile) panel.style.setProperty('--workspace-mobile-offset', `${y - area.top}px`)
      else applyPosition({ x, y })
      panel.dataset.placed = 'true'
    }
    fit()
    // Restoring saved windows must not steal focus on page load.
    if (trigger?.getAttribute('aria-controls') === id) {
      handleRef.current?.focus({ preventScroll: true })
    }
    const observer = new ResizeObserver(fit)
    observer.observe(panel)
    window.addEventListener('resize', fit)
    return () => {
      delete panel.dataset.placed
      panel.style.removeProperty('--workspace-mobile-offset')
      observer.disconnect()
      window.removeEventListener('resize', fit)
      dragRef.current = null
      resizeRef.current = null
      setDragging(false)
      if (panel.contains(document.activeElement)) trigger?.focus({ preventScroll: true })
    }
  }, [open, geometryLoaded, id, variant, saveGeometry])

  return (
    <div
      ref={windowRef}
      id={id}
      role="dialog"
      aria-labelledby={`${id}-title`}
      hidden={!open && !minimized}
      data-minimized={!!minimized || undefined}
      className="workspace-window"
      data-window-variant={variant}
      data-resized={size ? "true" : undefined}
      style={{ width: size?.width, height: size?.height, zIndex: 40 + layer, visibility: geometryLoaded ? undefined : 'hidden' }}
      onPointerDownCapture={onActivate}
      onFocusCapture={onActivate}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.stopPropagation()
          onClose()
        }
      }}
    >
      <div className="workspace-window-heading" data-no-translate>
        {open && variant === 'default' && <ChristmasPanelGarland />}
        <button
          ref={handleRef}
          type="button"
          className="workspace-window-handle"
          data-dragging={dragging}
          aria-label={`${title}. ${gardenCopy[language].moveWindow}`}
          title={gardenCopy[language].moveWindow}
          onPointerDown={(event) => {
            if (variant !== 'timer' && window.matchMedia('(max-width: 719px)').matches) return
            if (event.button !== 0) return
            const bounds = windowRef.current!.getBoundingClientRect()
            dragRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: bounds.left, top: bounds.top }
            event.currentTarget.setPointerCapture(event.pointerId)
            setDragging(true)
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current
            if (!drag || drag.pointerId !== event.pointerId) return
            moveTo(drag.left + event.clientX - drag.x, drag.top + event.clientY - drag.y)
          }}
          onPointerUp={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
            dragRef.current = null
            setDragging(false)
          }}
          onPointerCancel={() => { dragRef.current = null; setDragging(false) }}
          onLostPointerCapture={() => { dragRef.current = null; setDragging(false) }}
          onKeyDown={(event) => {
            if (variant !== 'timer' && window.matchMedia('(max-width: 719px)').matches) return
            const current = windowRef.current?.getBoundingClientRect()
            if (!current || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
            event.preventDefault()
            const step = event.shiftKey ? 40 : 10
            moveTo(current.x + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0), current.y + (event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0))
          }}
        >
          <GripHorizontal size={16} aria-hidden="true" />
          <span id={`${id}-title`}>{title}</span>
        </button>
        {headerAction}
        <button type="button" className="workspace-window-close" onClick={onClose} aria-label={t.common.close}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      {minimized && <button type="button" className="workspace-window-restore" onClick={minimized.restore} title={minimized.label} data-no-translate>↗ {minimized.label}</button>}
      <div className="workspace-window-content">
        <FitWindowToContentContext.Provider value={fitToContent}>{children}</FitWindowToContentContext.Provider>
      </div>
      {variant !== 'timer' && resizeEdges.map((edge) => (
        <button
          key={edge}
          tabIndex={edge === 'se' ? 0 : -1}
          type="button"
          className={`workspace-window-resize workspace-window-resize-${edge}`}
          aria-label={`${title}. ${gardenCopy[language].resizeWindow}`}
          onPointerDown={(event) => {
            if (event.button !== 0) return
            const bounds = windowRef.current!.getBoundingClientRect()
            resizeRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, bounds, edge }
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={(event) => {
            const resize = resizeRef.current
            if (!resize || resize.pointerId !== event.pointerId) return
            resizeFrom(resize.bounds, resize.edge, event.clientX - resize.x, event.clientY - resize.y)
          }}
          onPointerUp={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
            resizeRef.current = null
          }}
          onPointerCancel={() => { resizeRef.current = null }}
          onLostPointerCapture={() => { resizeRef.current = null }}
          onKeyDown={(event) => {
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
            event.preventDefault()
            const panel = windowRef.current
            if (!panel) return
            const step = event.shiftKey ? 40 : 10
            resizeFrom(panel.getBoundingClientRect(), edge, event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0, event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0)
          }}
        />
      ))}
    </div>
  )
}
