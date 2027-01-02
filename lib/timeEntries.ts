/** Rows per page. The longer page matches a filled Together panel beside the list. */
export const TIME_ENTRY_PAGE_SIZE = 8
export const TIME_ENTRY_LONG_PAGE_SIZE = 12
export const MAX_ENTRY_MINUTES = 24 * 60
export const MAX_ENTRY_NAME = 200
// Statistics walk every day since the first entry, so a mistyped year must not get through.
export const MIN_ENTRY_DATE = '2020-01-01T00:00'

// Time added by hand counts in the owner's own statistics but must not reach leaderboards,
// rooms or profiles. Those queries only take COMPLETED and CANCELLED, so an extended entry
// gets a status of its own.
const EXTENDED = '_EXTENDED'
export const extendedStatuses = ['COMPLETED' + EXTENDED, 'CANCELLED' + EXTENDED]
export const isExtended = (status: string) => status.endsWith(EXTENDED)
export const originalStatus = (status: string) => isExtended(status) ? status.slice(0, -EXTENDED.length) : status
export const entryStatus = (status: string, extended: boolean) => originalStatus(status) + (extended ? EXTENDED : '')
/** Finished sessions in statistics that only their owner sees. */
export const personalStatuses = ['COMPLETED', 'CANCELLED', ...extendedStatuses]

/** Running timers belong to the timer; breaks are not focus time. */
export const finishedEntries = {
  type: { in: ['WORK', 'TIME_TRACKING'] },
  status: { in: personalStatuses },
}

export interface TimeEntry {
  id: string
  type: string
  start: string
  end: string | null
  minutes: number
  /** What the timer measured. An entry with more minutes than this stays off leaderboards. */
  recordedMinutes: number
  ranked: boolean
  projectId: string | null
  projectName: string | null
  color: string | null
  taskId: string | null
  taskName: string | null
}

export interface TimeEntryPage { entries: TimeEntry[]; total: number }

/** Only the changed fields are sent. */
export interface TimeEntryChange {
  start?: string
  minutes?: number
  work?: { projectId: string; taskId: string | null } | { projectId: null; name: string }
}
