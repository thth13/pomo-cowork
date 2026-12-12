import { create } from 'zustand'
import { isFirstVisitScene, sceneForPath, isTimerScene, type TimerScene, type StudyScene } from '@/lib/timerScenes'
import { localTimerConfig } from '@/lib/localTimerConfig'

export function newSubject(name: string) {
  return { name, note: '', sessions: 0, minutes: 0 }
}

export function freshStudyDesk() {
  return {
    active: 0,
    subjects: ['General study', 'Math', 'Biology', 'Languages'].map(newSubject),
    notes: {},
    durations: {},
  }
}

const storageKey = 'pomo:timer-scene:v1'
export function rememberFirstVisitScene(path: string) {
  const scene = sceneForPath(path)
  if (!isFirstVisitScene(scene)) return
  try {
    if (localStorage.getItem(storageKey) === null) useTimerScene.getState().select(scene)
  } catch { /* Leave the workspace unchanged if storage is unavailable. */ }
}

export function savedScene(): TimerScene {
  try {
    const saved = localStorage.getItem(storageKey)
    if (isTimerScene(saved)) return saved
  } catch { /* Storage is optional. */ }
  return useTimerScene.getState().scene
}

interface SceneState {
  scene: TimerScene
  select: (scene: TimerScene) => void
  subjects: ReturnType<typeof newSubject>[]
  active: number
  notes: Partial<Record<StudyScene, string>>
  durations: Partial<Record<StudyScene, { focus: number; rest: number }>>
  rain: { volume: number; motion?: boolean }
}

// Notes and subject names never become public coworking task labels.
export const useTimerScene = create<SceneState>(set => ({
  scene: 'classic',
  select: scene => {
    set({ scene })
    try { localStorage.setItem(storageKey, scene) } catch { /* Keep the in-memory selection. */ }
  },
  ...freshStudyDesk(),
  rain: { volume: 30 },
}))

export function studySettings(scene: StudyScene) {
  const { focus, rest } = useTimerScene.getState().durations[scene] ?? localTimerConfig[scene]
  return { workDuration: focus, shortBreak: rest, longBreak: rest, longBreakAfter: 4 }
}
