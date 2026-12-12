export const focusPreferenceKeys = [
  'minimalTimer', 'offline', 'hideRoomSwitch', 'hideToolsPanel', 'hideTimerStats', 'timerStatsBelow',
] as const
export type FocusPreferenceKey = typeof focusPreferenceKeys[number]
export type FocusPreferences = Record<FocusPreferenceKey, boolean>
export type TimerStatsPosition = 'corner' | 'timer' | 'hidden'

export function readFocusPreferences(value: unknown): FocusPreferences {
  const data = value && typeof value === 'object' ? value as Partial<FocusPreferences> : {}
  return Object.fromEntries(focusPreferenceKeys.map(key => [key, data[key] === true])) as FocusPreferences
}

export const defaultFocusPreferences = readFocusPreferences(null)

export function timerStatsPosition(prefs: FocusPreferences): TimerStatsPosition {
  return prefs.hideTimerStats ? 'hidden' : prefs.timerStatsBelow ? 'timer' : 'corner'
}

export function timerStatsPatch(position: TimerStatsPosition) {
  return { hideTimerStats: position === 'hidden', timerStatsBelow: position === 'timer' }
}
