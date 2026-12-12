const STORAGE_KEY = 'pomo:guest-signup-prompt:v1'
const SHOWN_KEY = 'pomo:guest-signup-shown:v1'
let completedIds: string[] = []
let shown = false

// Two IDs in existing profiles also mean the invitation has already been shown.
export function recordGuestFocusCompletion(sessionId: string, early = false): boolean {
  if (shown) return false
  try {
    if (localStorage.getItem(SHOWN_KEY) === 'true') return false
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    if (Array.isArray(stored) && stored.every((id) => typeof id === 'string')) {
      completedIds = Array.from(new Set([...completedIds, ...stored])).slice(0, 2)
    }
  } catch {
    // Storage may be blocked; retain the count for this page's lifetime.
  }

  if (completedIds.length >= 2 || completedIds.includes(sessionId)) return false
  completedIds.push(sessionId)
  shown = early || completedIds.length === 2

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(completedIds))
    if (shown) localStorage.setItem(SHOWN_KEY, 'true')
  } catch {
    // The in-memory count still prevents repeated invitations.
  }

  return shown
}
