import type { LocalTimerVariant } from './localTimerConfig'

export type StudyScene = Exclude<LocalTimerVariant, 'stopwatch'>
export type TimerScene = 'classic' | 'aesthetic' | StudyScene

export const sceneLabels = {
  classic: 'Classic', aesthetic: 'Aesthetic', pastel: 'Sunset', rain: 'Rain', cozy: 'Cozy', anime: 'Anime',
} satisfies Record<TimerScene, string>

const routes: Record<string, TimerScene> = {
  '/aesthetic-timer': 'aesthetic',
  '/es/temporizador-aesthetic': 'aesthetic',
  '/aesthetic-study-timer': 'pastel',
  '/rain-timer': 'rain',
  '/cozy-study-timer': 'cozy',
  '/animedoro-timer': 'anime',
}

export function sceneForPath(path: string) {
  return routes[path.replace(/\/$/, '')] ?? null
}

export function isFirstVisitScene(scene: TimerScene | null) {
  return scene === 'aesthetic' || scene === 'pastel' || scene === 'rain'
}

export function isTimerScene(value: unknown): value is TimerScene {
  return typeof value === 'string' && Object.hasOwn(sceneLabels, value)
}
