'use client'

import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { createPlannerInput, dateKeyLocal, type PlannerMode } from '@/lib/studyPlanner'
import { parsePlannerSnapshot, plannerStorageKey, serializePlannerSnapshot, toPlannerDraft, type PlannerSnapshot } from '@/lib/plannerStorage'

export function usePlannerSnapshot(mode: PlannerMode, composing?: MutableRefObject<boolean>) {
  const key = plannerStorageKey(mode)
  const [snapshot, setSnapshot] = useState<PlannerSnapshot | null>(null)
  const [restoration, setRestoration] = useState<'restored' | 'invalid' | null>(null)
  const [storage, setStorage] = useState<'loading' | 'saved' | 'error' | 'conflict'>('loading')
  const [revision, setRevision] = useState(0)
  const lastSaved = useRef<string | null>(null)
  const savingBlocked = useRef(false)

  useEffect(() => {
    const draft = toPlannerDraft(createPlannerInput(mode, dateKeyLocal(new Date())))
    if (mode === 'calculator') draft.topics[0].name = ''
    const fresh: PlannerSnapshot = { draft, committed: null, completed: [] }

    try {
      const raw = window.localStorage.getItem(key)
      lastSaved.current = raw
      const restored = raw === null ? null : parsePlannerSnapshot(raw)
      setSnapshot(restored ?? fresh)
      setRestoration(restored ? 'restored' : raw !== null ? 'invalid' : null)
    } catch {
      setSnapshot(fresh)
      setStorage('error')
    }
  }, [key, mode])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return
      try {
        const storage = window.localStorage
        if (event.storageArea !== storage || storage.getItem(key) === lastSaved.current) return
        savingBlocked.current = true
        setStorage('conflict')
      } catch {
        if (!savingBlocked.current) setStorage('error')
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [key])

  useEffect(() => {
    if (!snapshot || savingBlocked.current || composing?.current) return
    try {
      const storage = window.localStorage
      const current = storage.getItem(key)
      const next = serializePlannerSnapshot(snapshot)
      if (current !== lastSaved.current && current !== next) {
        savingBlocked.current = true
        setStorage('conflict')
        return
      }
      if (current !== next) storage.setItem(key, next)
      lastSaved.current = next
      setStorage('saved')
    } catch {
      setStorage('error')
    }
  }, [composing, key, revision, snapshot])

  const retrySaving = () => setRevision(value => value + 1)

  const resolveConflict = (keepCurrent: boolean) => {
    try {
      const raw = window.localStorage.getItem(key)
      if (!keepCurrent) {
        const restored = raw === null ? null : parsePlannerSnapshot(raw)
        if (!restored) return 'missing'
        setSnapshot(restored)
      }
      lastSaved.current = raw
      savingBlocked.current = false
      setRestoration(null)
      retrySaving()
      return keepCurrent ? 'kept' : 'loaded'
    } catch {
      return 'error'
    }
  }

  return { snapshot, setSnapshot, storage, restoration, retrySaving, resolveConflict }
}
