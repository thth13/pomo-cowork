# UI ownership and behavior

## Sources

- User redesign request: pixel identity, sprout companion, care and work as food.
- README.md: coworking timer, tasks, real-time presence and statistics.
- services/sessionService.ts and components/PomodoroTimer.tsx: session lifecycle and completion.
- store/useTimerStore.ts: running/paused state and countdown.
- Existing API routes remain authoritative for permissions, billing and user data.
  This change introduces no server schema or authorization changes.

## Canonical UI map

Product update notifications reuse `Notification`, the existing owner-scoped read
API, Navbar inbox and notification history. `ProductUpdateProvider` and the
`CommunityDialog` product-update variant own explicit-click viewing; no automatic
opening occurs. `ProductUpdateToast` consumes Navbar's account-scoped inbox
snapshots and reuses `NotificationToast` for a 12-second invitation with a localized
open action. It waits for visible tabs and a free corner without an open modal;
browser storage deduplicates each account/notification, with a memory fallback.
Dismissal leaves the notification unread. Opening the inbox does not mark these notifications read. Opening
a known release marks it read with inline failure/retry while leaving content
available. Preview has no read/delivery side effect; account changes hide old content.
The admin Product updates workflow uses server `authorizeAdmin`, explicit send
confirmation and a unique user/release key for idempotent delivery to registered
accounts. No email or push is sent. The requested audience and click-to-open
behavior are documented in `docs/product-updates.md`; permission ownership remains
`lib/adminRequest.ts` / `lib/admin.ts`.

Product update activity records reaching the scroll body's bottom and explicit
dialog closure once each per opening. Close includes Escape, the close/Done buttons
and ordinary release-link navigation. Modified link clicks keep the dialog open.
Preview and account-change hiding create no events. The event API verifies the
notification belongs to the authenticated account and matches the release; admin
reads use `authorizeAdmin`. See `docs/product-updates.md` for event semantics.

ProjectList saving feedback belongs to the initiating control: project creation,
the parent project's add-task button, the changed task's checkbox, or the corresponding
rename/delete action. Spinner icons preserve control geometry, respect reduced motion,
and clear on success or failure. Shared mutation locking still prevents duplicate writes.

| Capability | Owner | Behavior |
| --- | --- | --- |
| Study planner forms and schedules | StudyPlanner, lib/studyPlanner.ts | Weekly and revision plans use inline field errors, first-error focus, explicit generation, bounded balanced scheduling, overload reporting and reversible template and regeneration actions. Dates are inclusive. The exam input is Last revision day. See docs/study-planners.md. |
| Pomodoro calculator | PomodoroCalculator, lib/studyPlanner.ts | Live focus, break and spare time with direct start, manual breaks and automatic completion marks. Timing edits preserve earlier checkmarks until the user applies or starts the new plan. The countdown resets on departure. |
| Study planner Date | Native input[type=date] in StudyPlanner | Browser/OS calendar popup language, geometry and keyboard behavior accepted; local today initializes date-only values; UTC calendar arithmetic prevents DST shifts; English display captions |
| Study planner local drafts | lib/plannerStorage.ts, usePlannerSnapshot | Each mode saves its draft, plan and checkmarks in the browser. It validates saved plans on restore and exposes failed saves and retry. Other-tab conflicts pause saving and offer a version choice. |
| Study planner local timer | useLocalStudyTimer, StudyPlanner | Prepare session then Start focus; pause/resume/reset; complete countdown marks one session; manually prepare/start a break. Existing account timer is untouched. Leaving resets the local clock |
| Study planner departure guard | UnsavedChangesGuard English copy/style variant, beforeunload | Existing native dialog owner intercepts navigation while a timer is prepared or persistence is unresolved; Stay here retains state. Browser unload warning is limited to those conditions |
| Homepage room switch | RoomSwitch, useRoomStore, useTimerStore | Compact native button outside and above the Active Sessions panel; cycles Global → every owned/joined room from /api/rooms/mine → Global. SWR scopes data by token and refreshes on focus; loading disables the button, and failures offer retry through the same button. Preserves the running-session lock. Other routes retain the timer control |
| Daily room challenge | RoomDailyChallenge, /api/rooms/[id]/challenge, sessionStats | Public/member read access follows room permissions; only the owner can save the name and daily target of at least 5 whole minutes (Prisma Int storage boundary only). No challenge is assigned by default; the owner uses Set daily goal in the room header to create one. Unconfigured rooms hide the card; opening the dialog does not create a record. Current members and owner share a UTC day; finished/stopped focus sessions in this room count. Ten rows initially, Show more in batches of ten. SWR refreshes progress every 30 seconds, on focus, membership changes, saves and midnight. CommunityDialog’s daily-goal variant shares the Premium dialog shell; separate hours and minutes (0–59) inputs edit the duration, with 1/4/8/12-hour shortcuts updating both fields. Existing goals retain their exact minute values; cards format durations in hours and minutes. CommunityDialog owns editing, field errors focus invalid input, failed saves preserve drafts, duplicate submits are blocked, and the room status toast acknowledges confirmed saves |
| Daily Flow | DailyFlow, useDailyFlowStore, lib/dailyFlow.ts | User Daily Flow request: project task selection with inline creation inside each expanded project; reorder/edit/reversible remove; current-task-only focus; explicit task completion independent of session completion; skip to queue end; existing timer stop on last completion; daily summary and Finish My Day; adding work reopens planning. History browses one local calendar day at a time and leaves the shared timer mounted |
| Daily Flow persistence and time | DailyFlowPersistence, useDailyFlowStore, useSessionRestore | Versioned browser-only storage per account/guest, no cloud sync; draft/queue/completions survive reload. Cursor high-water mark accumulates shared timer work/time-tracking seconds across sessions; pauses/breaks excluded; local midnight splits daily totals. Server snapshots reconcile account timers before closed-tab time is counted; guest snapshots restore active/paused timer. Unfinished work survives day rollover and returns to planning. Storage errors retain memory and offer retry; unreadable data is kept intact; other-tab conflicts suspend writes until explicit reload |
| Timer / session transitions | PomodoroTimer, TimerControls, useTimerStore, sessionService | Preserve existing start/pause/resume/stop/complete operations |
| Local practice timers | PracticeTimer, practiceTimerConfig, useLocalStudyTimer | Ten independent in-memory page instances; Start/Pause/Resume/Reset; manual stage preparation and start; 1–180 whole-minute overrides; Flowmodoro count-up prepares elapsed/5 rest, minimum one minute. No persistence, account timer, sessions, stats, audio or analytics calls. Finished status is announced without per-second live updates. Leaving/reloading clears state. See docs/seo-practice-pages.md for boundaries and manual checks |
| Native mini timer | useDocumentPictureInPicture, TimerPictureInPicture, TimerActions | User-opened Document Picture-in-Picture window; portal shares timer state, locale, action handlers and pending flags; closing never stops the session |
| Minimal floating timer | MinimalTimer, WorkspaceWindow timer variant, TimerActions | Settings page switch opens the in-page panel; account-backed preference persists and refreshes between tabs; shared TimerControls owns actions and mode selection with active-session locks; pointer/touch and arrow-key movement, saved position, viewport bounds, close/Escape without stopping. Mode and window visibility are separate: close/Escape only hides the window; left dock/mobile Timer toggles it. Only Settings switches modes. Large and corner timers stay hidden for the entire minimal mode. Appearance and timer settings reuse their existing dialogs. |
| Chrome extension | chrome-extension/background.js, app/api/timer, useSessionRestore | Account-authenticated popup and background worker control the server session without an open site; Pro gating, server completion rewards and guarded transitions are shared |
| Task selection | TaskPicker | Existing authored picker; reused |
| Daily Flow import | TaskPicker daily-flow variant, DailyFlow | Select unfinished tasks inside projects for the local queue during planning or focus. Project headings only expand; root projects cannot be selected. Each expanded project offers an input and Add task button; useQuickTasks/taskService saves the new task with that parent, then the user selects it. Failed creation preserves the draft and shows an inline retryable error; pending writes prevent duplicates. Preserve source ID/project caption; disable duplicates queued or completed on the current Flow day. Completion/rename stays local to Flow; ordinary timer selection stays intact. Shared useQuickTasks owns loading, retry and account scoping |
| Homepage timer mode | HomeWorkspace, useWorkspaceModeStore, SettingsModal | Open Daily Flow button replaces the ordinary timer in the central focus station on `/`, preserving workspace panels and coworkers. Mode persists in this browser; the Flow Pomodoro button returns to the ordinary timer. Switching preserves the shared session and Flow queue. Legacy `/daily-flow` redirects to `/?mode=daily-flow`; HomeWorkspace applies and removes that query parameter. Desktop station owns bounded scrolling; mobile retains document scrolling |
| Daily Flow scenery | app/appearance.css shared workspace scene adapter | Focus station owns the single glass surface; inner Flow shell stays transparent without extra blur/shadow. Flow text, inputs and borders share workspace-window scene roles; default backgrounds keep paper surfaces |
| Task loading | useQuickTasks, useTimerStore, taskService | Each mounted panel loads once on first opening, including empty results; reopening reuses shared task options. Task changes and session completion invalidate the load even while closed. Account changes and explicit retry require a fresh read; cancelled or failed reads are never cached |
| Task start in project lists | ProjectList, useTimerActionsStore, PomodoroTimer.handleStart | Play selects the task/project and starts through the mounted timer’s existing persistence, socket and service-worker flow. Starts WORK unless the current mode is time tracking; completion remains a separate checkbox. Existing sessions, pending timer actions and completed items disable starting another session; fresh task data is checked before starting. No active session is implicitly cancelled by the task action |
| Projects table | ProjectList table variant, MyProjects | Native table on /projects; creation dates follow I18nProvider and browser timezone; name button expands shared tasks; narrow screens scroll the table region; activity ordering is preserved |
| New task destination | ProjectList shared inline task form | Workspace and /projects create tasks inside each expanded project; the parent is fixed by that disclosure. Only unfinished projects accept tasks; success clears that project's draft, failure preserves it. No top-level task composer. When no projects exist, the workspace shows the localized prompt “Create your first project and tasks.” below the creation field, without a link |
| Workspace project creation | ProjectList, useQuickTasks, taskService | One top input creates a root project with no parent selector or type toggle. Enter/arrow submits; blank titles and duplicate submissions are blocked, IME composition does not submit. Success clears the title and expands the new project; failure preserves the draft |
| Task actions | ProjectList, ProjectActions task variant, CommunityDialog, useQuickTasks, taskService | Small vertical ellipsis replaces the standalone Delete button in both task-list layouts. Rename edits the title directly in the row; Enter/check saves, Escape/cross cancels, composition never submits. Pending saves block repeats and cancellation; errors preserve the draft inline. Completion restores focus to the task menu trigger. Delete confirms the named task and permanent removal, starts with Cancel focused and blocks duplicate submission/dismissal while saving. Failure stays open with retry feedback; success updates shared task options, announces deletion and focuses the parent project disclosure. Existing owner-scoped task API remains authoritative |
| Project actions | ProjectActions, ProjectList table variant, CommunityDialog project-action variant | Minimal vertical ellipsis at the right appears on row hover, keyboard focus or while its menu is open; stays visible on devices without hover. Opens Rename/Delete via a portaled, viewport-bounded menu with keyboard navigation, Escape and outside dismissal. Menu and dialogs reuse scene glass tokens when scenery is rendered. Compact dialogs use a small borderless heading and close icon; rename initially focuses the name field, deletion focuses Cancel. Rename preserves failed drafts; deletion confirms the named project and all its tasks (prisma/schema.prisma ProjectTasks cascade). Existing owner-scoped task API and useQuickTasks own mutations; pending dialogs block dismissal/repeats, success announces changes and deletion focuses the list |
| Extension task Select/Listbox | Native select in chrome-extension/popup.html; popup.js owns options | Chrome-owned popup geometry and keyboard behavior accepted for selecting unfinished account tasks; no task creation in the popup |
| Forms and settings | SettingsModal, existing .input and .btn | Existing settings workflow; shared visual adaptation |
| Scrollbar | app/globals.css | Global visible baseline, theme tokens and forced-color fallback |
| Notifications | useNotifications / NotificationToast | Existing global session feedback |
| Notification history | NotificationsMenu, app/notifications, /api/notifications | Permanent View all notifications link opens owner-scoped history, including read records. Newest first with stable createdAt/id ordering; Load more fetches 30 records via an owner-validated cursor. Opening history alone does not mark records read. Explicit Mark as read and invitation accept/decline persist through existing endpoints; confirmed mutations update rows and the Navbar badge through notifications-updated. Pending invitations retain actions even if already read. Wrapped opens via the existing provider; profile and accepted-room links use existing destinations. SWR scopes cache by token, refreshes on focus/events, retains rows on load-more failure and offers retry. Loading, empty, failed and signed-out states are explicit; expired sessions offer AuthModal. Dates use the active locale and browser timezone |
| Feedback chat | FeedbackWidget, useSupportChat, /api/support, AdminSupportReplies | Corner panel shows the signed-in user's own messages and replies as one chat, oldest first. Replies carry the tomato icon and the name Pomo. Enter sends, Shift+Enter adds a line; a failed send keeps the draft. The unread count arrives with /api/auth/me; replies are marked read once shown. No requests while the chat is closed; while open in a visible tab it refreshes every 10 seconds. Admins reply under each message in Support inbox; senders without a registered account can only be answered by email |
| Support page | app/support, SupportPage, SupportConversation, /api/support | Public address for the App Store and the site footer. Registered users get the Feedback chat above, open for as long as the page is. Everyone else writes with an email address for the reply: fields are checked on submit with focus on the first invalid one, a failed send keeps the text, success names the address and offers another message |
| Progress / rank | TodayContribution / lib/ranks.ts / useAuthStore | Dock opens existing progress panel; localized current XP rank is available in its accessible name and tooltip |
| Personal daily goal | DailyGoal / useDailyGoal / useTodayStats / /api/stats/today | Dedicated dock/mobile-menu WorkspaceWindow. Existing browser-local day_goal_USER (or guest) storage is retained, including legacy numeric goals. Targets are 1–99 whole completed Pomodoros or 0.5–24 hours; Save commits, Cancel preserves the stored goal, storage errors preserve the draft. Same-tab and cross-tab changes synchronize. Goal repeats daily; progress uses the viewer's local-day start/end and session startedAt. Only completed WORK sessions count as Pomodoros; effective time includes completed/stopped WORK and TIME_TRACKING sessions. Guest totals use the existing anonymous identity resolver without creating users or admitting registered IDs. Ranking/community rules remain unchanged. Both progress windows share auth/day-scoped SWR data and refresh after sessions, on focus/reconnect, every five minutes while visible and at local midnight. Errors provide Retry; unknown totals never render as measured zero. |
| Presence surface | ActiveSessions / HomeWorkspace | Homepage uses a permanent right-side rail with flat coworker rows; stacks below the centered timer on narrow screens. Up to 719px, a 44px up/down disclosure smoothly collapses the full list into a horizontal avatar/elapsed-time strip; the visible title is omitted, accessible names remain. Sessions stay mounted and profile links remain available; reduced motion disables animation. Room screens retain panel variant |
| Companion feedback | PocketGarden | Local, stable role=status region; no overlay or focus stealing |
| Companion state | usePetStore | Local browser persistence; localStorage failures fall back to memory with visible notice |
| Theme | DocumentHtml | Fixed light mode |
| Timer appearance | AppearanceSettings, AppearanceProvider, WorkspaceBackground, useAppearanceStore | Native modal with keyboard-operable Backgrounds, Themes, Special Themes and Timer font tabs. The dialog opens on Backgrounds. In Classic on the homepage, Workspace style is the last tab. Themed home timers show a wallpaper gallery and offer Back to Classic in the main menu. Site themes apply immediately across all routes. Christmas Night, Christmas Parcel, Pocket Garden (default), Graphite and Glass are free and appear in that order in Themes. Both Christmas themes include a wallpaper and pausable snowfall. Christmas Parcel adds static snowdrifts and its wrapping paper is also available in Christmas Wallpaper. White appears immediately after Glass. White and all subsequent themes require active Pro. In Special Themes, Pocket Garden Night is free. Studio, Brutalism, Neobrutalism, Windows 95, Deep Survey and Moonrise require active Pro, including their bundled backgrounds. Locked choices use the shared paywall. Selection, restoration and access sync enforce the entitlement; inactive premium preferences fall back to Pocket Garden for the site theme and Pixel for the timer font without erasing the saved choice. The early page bootstrap applies only free themes until auth is verified. Existing browser storage, cross-tab restoration, reset and unavailable-storage feedback cover style selection; missing or invalid theme and font values fall back to Pocket Garden and Pixel. Root data-window-design reaches portalled windows without remounting their content. Images apply and persist after loading; shared timer digit style with Pixel first, and optional image/video scenery |
| Background access | AppearanceSettings, useAppearanceStore, lib/appearance.ts | The free background list in DESIGN.md applies to selection, restoration and initial page load. Locked choices open the shared paywall. Without active Pro, a saved premium background falls back to the Pocket Garden grid while preserving the saved preference. |
| Statistics Select/Listbox | Native select in app/stats/page.tsx | OS-owned popup for the finite annual heatmap year range; browser geometry and keyboard behavior accepted |
| Locale | I18nProvider | English and Spanish, including new companion copy |
| Language Select/Listbox | Native select in LanguageSwitcher, settings variant | English/Spanish from I18nProvider; changes apply immediately and persist in this browser through the existing provider. Native OS popup geometry and keyboard behavior accepted; separate from Save settings |
| Homepage navigation | Navbar compact variant | Shared navigation disclosure; outside click and Escape dismiss; Escape restores trigger focus; guests retain navigation and login |
| Workspace dock labels | HomeWorkspace / app/globals.css / app/workspace-compact.css | Short single-line localized labels below 22px icons (20px in compact mode) replace tooltips; Progress keeps the rank in its accessible name. An uppercase TOOLS heading sits above evenly spaced buttons with thin inset separators; mobile menu keeps its existing visible labels |
| Timer help | PomodoroOverview / WorkspaceWindow | Full heading and overview render in the initial server HTML independently of workspace loading/auth; one persistent copy in the window. Question-mark dock button opens it; close, Escape or dock toggles dismiss; always closed on page load and excluded from saved open panels |
| Workspace overlays | WorkspaceWindow | Compact non-modal windows. First placement chooses free space near the dock and minimizes overlap when crowded. Reopening restores the saved placement even if windows overlap. Viewport fitting affects only the displayed position. Supports pointer and keyboard movement and resizing, click/focus stacking and Escape/close/dock dismissal. Mounted content preserves drafts. Each window persists its geometry in localStorage. |
| CRUD / permissions | Existing task, room and auth services/API routes | No workflow or permission changes |

## Public project directory

Blog routes are resolved by `lib/journal/routes.ts` and share BlogHeader through
JournalNav. BlogHeader owns navigation and publish entry; AuthModal owns sign-in, and profileHref owns public blog/account destinations.
KofiWidget omits the support entry on those routes, and JournalBackToTimer renders
no extra link. The header's Timer link returns to `/`. The catalog begins with
project cards and retains a screen-reader h1. Personal `/projects` keeps workspace chrome.

Sources: `lib/journal/queries.ts` publicProjectData/profileByUsername,
`lib/journal/projectSocialApi.ts`, and `lib/journal/projectOverview.ts`.
`/projects/public` and the read-only `public-projects` journal endpoint are available
to guests. Visibility is PUBLIC and authors must be non-anonymous; API responses
select public identity fields and aggregate statistics without task names. Page is URL-owned. The count, search, status and sorting toolbar is removed; legacy
q, status and sort parameters do not filter the visible catalog and are dropped on navigation. Server pages contain 12 cards with stable ID
tie-breaking. The catalog uses newest-first creation time ordering.
FollowButton's bookmark variant owns subscriptions,
auth, pending and retry behavior. Loading, retryable failure, empty and no-results
reuse journal primitives. Cards link to existing public project and author routes.

## Guest registration invitation

PomodoroTimer counts completed WORK sessions for guests, excluding breaks and cancelled
timers. GuestSignupModal appears once after the first saved focus session in a themed timer or the second completion in Classic, with
deduplicated session IDs in `pomo:guest-signup-prompt:v1` and an in-memory fallback.
Its native modal dialog owns focus containment, background isolation and Escape dismissal;
existing pixel tokens own presentation. The registration action closes the invitation
before opening AuthModal in register mode. Guests may dismiss and continue focusing;
auto-start behavior is unchanged. English and Spanish copy follows I18nProvider.

## Chrome extension timer

Source: user clarification dated 2026-10-09. The extension is an independent,
account-authenticated client. `/extension/authorize` reuses AuthModal for email/Google
sign-in and explicit account approval; the handshake is bound to the originating tab,
allowed origin and a 10-minute random requestId. Existing JWT credentials are sent
only to the extension ID pinned by lib/extensionIdentity.ts and the manifest public key,
through Chrome external messaging, never in a new URL, and validated on the server.
Chrome local storage is restricted to trusted extension contexts; the token is
removed on extension sign-out/HTTP 401 and is not synced to other browser profiles.
Signing out leaves the site account and server timer intact. The content script
relays only account-scoped timer invalidations to the page; it never transfers
credentials or timer snapshots. The old window-message credential bridge stays removed.

`app/api/timer` owns account state and extension actions. Existing session routes
own persistence, ownership checks, progression and rewards. Extension controls check
session ID/updatedAt; route transactions serialize per user and reject stale changes.
Registered website starts also require no existing server timer; a conflict rolls
back their temporary local session and restores the server session. Nonterminal
updates cannot reactivate an already ended session.

Timer synchronization has no periodic polling. Successful site session/settings writes
emit account-scoped BroadcastChannel invalidations to other tabs and Chrome external
messages to the extension. The worker validates the sender origin and matches
the connected account before reading authoritative state; it notifies site tabs through
the content script and pushes popup snapshots through chrome.storage.session. No tokens
or timer state are accepted through this event bridge. Individual runtime messages wake
the worker when needed; synchronization does not depend on keeping a port alive.
The extension removes the legacy heartbeat alarm and retains only the session deadline
alarm. Chrome sleep/shutdown can delay completion; failed deadline reads recover on
the next opening, user action or browser startup. Server startedAt,
paused remaining seconds and a server-clock offset own displayed time. Repeated
completion uses the canonical idempotent server reward handler. No auto-start is
added to the extension. `useSessionRestore` reconciles the site's timer and settings
with its account on mount, focus, reconnection, browser events and local actions.
Other-device changes are discovered on focus/opening rather than pushed live.
Countdown ticks remain local. Local pending/temporary transitions
and stale reads are not overwritten. Remote ending updates presentation without
another completion write. Site auto-start is cancelled on remote endings.

Duration API limits remain focus 1–60, short break 1–30, long break 1–60 and long
break after 2–10. Time track keeps account Pro eligibility and the 24-hour limit.
Settings saves affect the next session; failure preserves drafts with visible feedback.
New extension sessions are global, with an optional title; existing sessions retain
their site project/room/task binding. The popup loads unfinished tasks through the
authenticated `/api/tasks` endpoint on popup state refresh,
with a 15-second minimum interval between task reads. It preserves the
selected task across state updates, session completion and popup reopening using account-scoped
Chrome local storage. A deleted or completed task is cleared on a successful list refresh.
The LCD omits task names; running controls are Pause and Stop, paused controls are
Resume and Stop. It hides the picker when the list is empty, and locks
selection during a session. Task-loading failures keep timer controls available and
retry on the next refresh. Account changes discard the previous task list/selection;
late responses from another account are ignored. Synchronization status appears to
the left of an outlined nickname chip and hides during connection failure; the
full recovery message appears below the row. Its non-modal sign-out disclosure closes on outside click, focus
exit or Escape (which restores trigger focus). Time track uses an immediate switch
inside timer settings, disabled during sessions or without Pro; the Pomodoro mode
buttons are hidden while tracking. Popup draft settings are transient and survive
state updates. Account changes clear drafts. Language follows authorization (English/Spanish).
Network failure disables controls until fresh sync; uncertain commands are not retried
silently. `chrome-extension/README.md` documents installation and manual verification.
No builds, application startup, tsc or runtime tests are run per user instructions.

## Native mini timer

The mini timer opens only from a user click in a supporting secure browser context.
Unsupported browsers and rejected opening requests receive localized inline feedback;
there is no popup fallback promising always-on-top behavior. Browser chrome owns window
movement, resizing, closing and returning to the main tab. Closing or pressing Escape
inside the mini window leaves the timer running; unmounting the owning timer closes it.
It is never reopened automatically. Shared TimerActions preserves Stop/Reset labels
and the existing session lifecycle, with pending operations disabling actions in both
views. The existing useTimerSync interval pair runs on the mini window while open and
returns to the main window on close; no second countdown or session is created.
The mini window reuses TaskPicker and useTaskMenu with its own disclosure state and
the shared selected task. As on the main timer, choose or clear a task before starting
a work/time-tracking session; existing sessions keep their task binding. Portals,
outside clicks and viewport measurements use the trigger's owning document/window.
Escape dismisses an open task menu first; a subsequent Escape closes the mini window.

## Companion rules

A new companion starts with 65 fullness, 75 happiness, 70 water and no food. A successfully
saved completed focus session awards one food per 25 minutes (minimum one for sessions
of at least one minute) and experience equal to its whole focus minutes. A stopped
TIME_TRACKING session awards only its actual whole worked minutes, after successful
save. Cancelled regular pomodoros and breaks award nothing. Session IDs deduplicate
rewards within the retained local history; the existing timer guards duplicate completion.
Historical server sessions are not imported. Level increases every 100 focus minutes;
stage changes at levels 3 and 5. The garden gains a flower at level 3.

Feed consumes one food and restores up to 30 fullness. Pet restores up to 25 happiness;
water restores up to 30 water, each with a separate 30-minute cooldown. Full meters
disable their corresponding action. Fullness declines by 2/hour, happiness by 1/hour,
water by 1.5/hour, clamped to zero. Time away never kills the companion or removes XP.
Needs refresh when the panel opens, every 30 seconds and on focus. Storage events refresh
other open garden tabs. This is a shared companion per browser, not account/cloud sync;
clearing site storage resets it. Cross-tab simultaneous mutations have localStorage's
last-write-wins behavior, not transactional server guarantees.

Care stays in place, updates the corresponding meter, briefly changes the character's
expression, and announces localized feedback. Unavailable food and cooldowns have
visible explanations. Storage unavailable: actions continue in memory and the footer
explains the progress will not survive closing the page.

## Verification

Below 720px, Navbar's compact disclosure moves to the top left and owns access to
all five workspace tools; HomeWorkspace supplies the same actions as the desktop dock.
Tool selection dismisses the menu and focuses the window. Closing from inside a
mobile window restores focus to the menu trigger. WorkspaceWindow uses full-width,
bounded panels on mobile; saved desktop geometry does not constrain their layout.

Homepage chat, history, tasks and progress open through WorkspaceWindow from a labeled left icon dock with even spacing and thin separators. Multiple windows can remain open;
the background stays interactive. Closing from inside restores focus to the opener.
The shared footer and retired free-month promotion are no longer mounted in the shared layout.
The homepage occupies one viewport without document scroll; lists and windows own
internal overflow, with internal timer overflow as a fallback for very small screens.
No new remote searches or server mutations other than existing session saves.
Static review covers completion vs cancellation, break exclusion, cooldown guards,
no-food guard, persistence fallback, locales and responsive rules. Browser verification
is pending because the user requested to run and test the project themselves.

The homepage companion is temporarily commented out; its implementation and stored state remain intact.

## Leaderboard workflow

`app/api/stats/leaderboard/route.ts` remains authoritative for ranking and totals.
`/leaderboard` includes only entries with positive focus minutes, ordered by the server's
rank; work and time-tracking sessions retain their existing counting rules.
`/users` permanently redirects to `/leaderboard`, preserving query parameters.
The separate Rank column uses lifetime experience and the shared `getRank` thresholds.
The existing API returns the complete dataset, so search and 100-row pagination are
local. Period, offset, applied dates, query and page persist in URL parameters using
replaceState; popstate restores the view. Period/search changes reset to page one;
out-of-range pages display the last available page. No server paging is implied.

`LeaderboardDateFilter` shares period navigation and the inline range picker between
the global and room leaderboards. `lib/leaderboardPeriod.ts` shares their server
calendar boundaries and labels. Room rankings default to the current month and
persist filters in roomPeriod/roomOffset/roomStartDate/roomEndDate URL parameters.
`app/api/rooms/[id]/stats/route.ts` retains room authorization and applies optional
period filters only to topUsers; overview totals and weekly activity keep their
existing scope. Requests without a period retain lifetime room rankings.

The existing DayPicker owns calendar navigation and range selection. Its expanded
inline region is non-modal: the page remains available and Tab follows document order.
Draft dates never request data until Apply; Cancel/Escape discard them on reopening
and return focus to the trigger. Request cancellation guards stale responses, a
20-second timeout offers recovery, and Retry retains filters. Loading/error states
hide stale totals and personal ranking. Profile navigation uses native links to
`/user/[id]`; search has an explicitly labeled clear action returning input focus.
English/Spanish messages and numeric/date formatting follow I18nProvider; shared
Navbar, buttons, focus and scrollbar tokens retain their canonical owners.

## Statistics presentation

`app/stats/page.tsx` retains `/api/stats` and `/api/tasks/sessions` as its data
owners, with existing Pro gating and AuthModal/PaywallModal flows. Navbar compact
variant owns navigation, LatestActivity owns session history. The native year select
keeps platform-owned popup behavior. The existing activity-period disclosure uses
buttons with expanded state, Escape dismissal and trigger focus restoration.
The annual heatmap preserves keyboard focus and date/value labels. Route styles
use global theme and scrollbar tokens; page scrolling remains natural.

## Online session data

Per the user's socket-only online-list requirement, `hooks/useSocket.ts` and
`socket-server/src/index.ts` own the list consumed by `ActiveSessions` on home and
room screens. The list uses in-memory socket snapshots only, including public
profile metadata and running/paused timer state. Empty snapshots and disconnects
clear stale rows. Reconnect republishes the current timer; another open tab can
republish the same timer when its owning socket disconnects. Session history and
own-timer restoration retain their existing API owners. The retired active-list API
also supplied admin-only registration dates; these are no longer shown in online
cards and are never added to the public socket payload.

Active Focus Friends pairs in the same list belong to the website. The socket server
reads `/api/friends/active` after a change, at a phase end and every minute, then sends
`pairs-update`. Clients poll that route every 10 seconds only while the socket sends no pairs.

Private Focus Friends state never travels over the socket, whose presence IDs are not
authenticated. `friends-changed` only tells a page to read `/api/friends` again. Signals
are kept while disconnected and a reconnect triggers one read. While connected, polling is
a safety net: every 2 minutes, or 30 seconds in a shared session. Pending invitations,
the ready check and the open panel keep their short intervals.

Timer ownership is fixed when the local session starts. Changing identity clears
that local timer and its service-worker countdown; it does not cancel its database
record or publish it under the next account. Same-account profile changes still
refresh the public snapshot. Pending activity is sent only under its original owner.

Start/end activity uses an acknowledged, retried queue in the current tab. Replayed
starts cannot repopulate online presence, and the server deduplicates lifecycle
operations by session ID. Chat-message linkage lives separately from the online
list, so reconnect and an immediate stop during start-message persistence retain
correct activity cleanup. Recovery is in-memory: the client queue lasts until page
reload, and server activity/deduplication expires seven days after a session is no
longer online (or on server restart). Chat database persistence remains best-effort.

## Search landing workflows

`components/seo/SeoLandingPage.tsx` owns the server-rendered English landing content.
`SeoWorkspace` reuses PomodoroTimer, TimerControls, SettingsModal and ActiveSessions;
there is no separate countdown, session service, room membership or presence source.
The page presets initialize only an idle timer once per route mount, never overwriting
an active/paused session or later settings edits. Landing Reset is a label variant
of the existing stop/cancel operation, with the same persistence and feedback.
Timer and presence controls retain the user's English/Spanish locale, marked by a
local lang attribute; the surrounding editorial content remains English.

In-page CTAs navigate to the real timer. Room CTAs navigate to the existing directory;
they neither create rooms nor synchronize other participants' timers. Existing account
and Pro workflows remain authoritative. InitialLoader does not cover public landing
copy. Timer readiness waits for authentication, while disconnected live activity has
an explicit unavailable/reconnecting state and the existing socket manages recovery.
Only static inspection and lint/audit are performed; browser, build, and typecheck
verification remain excluded by the user's instructions.

## Daily habits

The requested habits feature is owned by `app/api/habits` and the Habit / HabitCompletion
models in `prisma/schema.prisma`. `resolveTaskUserId` preserves the existing task
identity contract for authenticated and anonymous users. Reads and mutations are
owner-scoped; upgrading the same anonymous user preserves their habits. Logging into
an existing account follows existing task behavior, without merging guest data.

| Capability | Canonical owner | Behavior |
| --- | --- | --- |
| Habit CRUD and feedback | components/Habits.tsx, hooks/useHabits.ts | Shared checklist, pending locks, inline errors, stable live status, retry |
| Habit name form | HabitNameForm in components/Habits.tsx | Labeled native text input, explicit validation, retain failed submissions |
| Habit history dates | lib/habits.ts, Habits | Local calendar date keys, seven-day button grid, native table, no date picker |
| Habit statistics | lib/habitStatistics.ts, components/HabitStatistics.tsx | Read-only aggregation of the same useHabits snapshot; 7/30/90-day totals, fixed 90-day calendar, five-row local ranking pagination |
| Quick access | HomeWorkspace, WorkspaceWindow, Navbar | Existing dock/disclosure and non-modal window behavior |
| Theme and scrollbars | app/globals.css | Existing runtime tokens, global scrollbar baseline |

Every habit is daily. One date-only completion per habit can be set or undone;
repeated writes of the same desired state are idempotent. Creation uses a client
operation ID to prevent duplicates when retrying an uncertain request. The browser's
local calendar owns today, refreshing after midnight and on focus. Future dates and
dates before creation are disabled. Current streak includes yesterday when today
has not yet been completed. Archival preserves all history; Restore is available in
the archive section. No permanent delete is introduced.

Habit creation, editing, archival and restoration do not display success messages
above the checklist. The existing live status region reports save failures only.

Per the October 27, 2026 product decision, `lib/habitAccess.ts` allows two active
habits without active Pro access; creating or restoring a third returns the typed
`HABIT_LIMIT_REACHED` response. Both operations serialize on the user row within
their transaction. Archived habits do not count, existing habits remain usable,
and retries of an existing creation remain idempotent. Only a denied mutation
opens the shared PaywallModal with localized habit-specific copy; the form retains
its draft. No permanent limit label or quota counter appears in the interface.

SWR owns identity-separated caching and focus/minute refresh. Pending writes preserve
controls and show errors without claiming success. Changing identity hides the prior
account's list. History renders all personal habits in week-sized columns; horizontal
scrolling belongs to the table wrapper. Empty, loading, failure and success states are
shared between the full page and workspace panel. The personal route is not indexed.

Full-page statistics count currently active habits only, from each habit's start date
through the local today (inclusive). The selected period owns completion rate,
check-in count, perfect days, best single-habit consecutive streak and per-habit
progress. A perfect day requires at least one scheduled habit and all of them done;
days before creation never enter the denominator. No eligible days yields an
unavailable rate, not a fictional percentage. The calendar always covers the last
90 days, explicitly labeled independently of the summary period. Day selection is
read-only, with a visible caption, arrow/Home/End keyboard movement and one tab stop.
Archiving/restoring and successful marks update the same snapshot without extra API
requests. The compact workspace checklist does not render statistics.

Verification is static only per user instructions. Targeted ESLint and Prisma client
generation are allowed; running the application, builds and tsc are excluded. The
schema migration must be deployed before the new API is used.

## Additional statistics route

`/statistics` preserves `/stats`; its read-only `/api/statistics` uses the same bearer
identity and owner-scoped PomodoroSession records. Existing `/stats` Pro behavior is
preserved: the weekly overview is available to authenticated users, while detailed
analytics require active Pro access, checked on the new endpoint. Navbar, AuthModal,
I18nProvider, global scrollbar tokens, and `lib/ranks.ts` remain canonical owners.
Apart from time entry edits below, there are no writes, schema migrations, new billing rules, or fabricated user records.

Basic accounts also see an all-time work-session summary below the weekly overview,
using only the real API summary: total focused minutes, total sessions
and average focused minutes per session. No sessions means zero totals,
an unavailable average and a link to start focusing. This panel is outside the Pro preview.

`lib/statistics.ts` aggregates positive effective minutes using `lib/sessionStats.ts`,
including manual stops and time tracking. Completion counts include only COMPLETED
focus sessions. The browser's IANA timezone determines calendar attribution; weeks
begin Monday and current-week totals compare with the full previous week, labeled as
in progress. Days use the established end-date attribution. Time-of-day distributions
weight session start hours by effective minutes, since pause intervals are not stored.
Timeline blocks represent recorded start/end windows, including pauses, and say so.
Break averages are nullable and use actual break sessions. Projects are explicitly
grouped by task name; the top five plus Other preserve the complete distribution.
The score is a disclosed 60-point active-day + 40-point completion-rate habit indicator;
XP and rank use the existing persisted experience, without introducing separate levels.

The map has 3/6/12-month view controls, one keyboard tab stop with arrow/Home/End
navigation, and persistent selected-day details. Timeline and task selections expose
the same details to keyboard and touch users as their hover titles. SWR isolates data
by token/user/timezone, refreshes on focus/minute, and bounds requests to 20 seconds.
Authentication failure hides data and provides sign-in; loading, empty, error/retry,
stale-refresh and Pro states are explicit. New-user empty states return to the timer.
Only static review, targeted lint and design audits are run under the user's instructions.

`TimeEntries` lists finished focus and time-tracking entries after the focus map,
score and mountain blocks, or below the time report when there are no sessions to chart.
It takes the left half of the page (focus windows and Together fill the right; one column
up to 900px), and both columns end level. On see-through themes this row has a denser
surface. Entries come eight per page (twelve once Together has sessions to show),
grouped by day, with an optional day filter. `/api/statistics/entries` owns listing,
editing and deletion for active Pro accounts; others see a locked panel that opens
the paywall. Editing covers project, task or name, start and duration, and an entry
cannot end in the future. Edit and Delete live in each row's `ProjectActions` menu. Raising the duration above what the timer recorded gives
the entry an `_EXTENDED` status. Statistics only the owner sees include it
(`personalStatuses`, `personalStatusSql`); leaderboards, rooms, public profiles and
comparisons with others take only COMPLETED and CANCELLED and leave it out. The form
warns before saving and the list marks the entry. Going back to the
recorded duration or less ranks it again. Experience and streaks already awarded do not change.

## Timer appearance

AppearanceSettings follows the native modal pattern of GuestSignupModal: focus is
contained, the page is inert, Escape/close/Done dismiss, and focus returns to its
trigger. A vertical tablist on the left uses Up/Down and Home/End to navigate
categories while the selected panel scrolls independently on the right.
Image choices load and decode the full-size asset before applying and saving.
The pending gallery tile shows a spinner while the previous background stays visible.
Only the latest choice may apply; reset and cross-tab restore cancel pending choices.
Failures preserve the previous background and offer a localized retry after a bounded
20-second wait. Other appearance changes apply immediately and save automatically.
The footer shows a notice if browser storage is unavailable.
Reset restores the default background, pixel face, video playback preference
and the workspace's built-in animation.
Native radio groups own arrow-key choice; there is no authored select popup.
The six new image choices (three landscapes and three gradients) and five new fonts are Pro-only. Locked
tiles remain visible with a Pro badge and use native buttons with localized plan-view
labels. Activating one closes the native appearance dialog before opening the existing
PaywallModal from `/statistics`; closing the paywall restores the appearance trigger.
Available choices retain native radio behavior. Billing and signup retain their shared owners.

AppearanceProvider restores validated catalog IDs after hydration. The versioned
`pomo:appearance:v1` localStorage record includes the background, window design,
timer style and font, playback state and timer effect.
Storage failures keep choices in memory and show an inline notice. Storage events
sync tabs, using the browser's last write; settings do not change timer/session state.
`lib/proAccess.ts` shares the existing active-Pro predicate with server authorization.
The appearance store checks entitlement for selection, asynchronous image completion
and restore. AppearanceProvider synchronizes auth changes, expiry and tab visibility.
Unavailable Pro preferences remain saved but render the default background/pixel font
until access returns. This also avoids applying Pro assets while authentication loads.
No database, room-membership or billing workflow is changed.

The Effects tab and the themed home timer's Workspace menu offer the same free
radio choices. The first tile, No effect, hides the timer's particles.
Each of the six effects uses a fixed intensity of 80%. Older saved intensity
values are ignored. Until a choice is made the active scenery supplies its own effect.
Selecting an effect leaves the wallpaper, video playback and sound settings intact.
Hidden tabs pause the animation. Reduced motion and forced colors hide the overlay.

WorkspaceBackground is mounted by the home and search timer shells. Only the chosen
full-size scene loads; the settings gallery uses still thumbnails, never preview videos.
Videos loop muted, pause with document visibility, and use a static poster with reduced
motion. Playback controls are available in the appearance dialog only; no playback button overlays the workspace. Media errors and
autoplay rejection have localized feedback and retry; a 20-second loading timeout
prevents indefinite pending feedback. Posters/page colors remain readable fallbacks.
Source links lead to the corresponding Mixkit item. Asset provenance lives in
`public/backgrounds/README.md`. TimerPictureInPicture observes the same digit choice.

Verification remains static: no application launch, test build or tsc, per user request.

## Community profiles and rooms

Room creation/settings and destructive confirmations use `CommunityDialog`, a native
modal with contained focus, Escape/close dismissal and focus restoration. Pending
mutations disable duplicate submission and dismissal. Privacy uses native radio
groups; required room names receive inline feedback and focus. Existing APIs, Pro
gates, membership behavior and server-owned permissions remain authoritative.

Room and member destinations are native links. Owner-only invitation search debounces
input, handles composition, cancels obsolete requests and exposes loading, empty and
error states. Member and wall-message deletion controls remain visible for touch and
keyboard users. Failed deletion keeps its confirmation open with feedback.

Profiles use cancellable, bounded initial reads and explicit loading/error/retry
states. Missing statistics are unavailable rather than fabricated zero totals. The
yearly map has one tab stop, arrow/Home/End navigation and persistent selected-day
details. Wall posting preserves its draft on failure and provides a visible character
count. `/profile` resolves to `/user/[id]` after authentication; guests can sign in.

Shared owners remain Navbar, AuthModal, PaywallModal and the theme tokens. Validation
for this redesign is source review, targeted ESLint, CSS parsing and static design
audits; browser layout and runtime flows require the user's own application testing.

## Rank-up feedback

`components/NotificationToast.tsx` owns toast presentation and dismissal; its `rank-up`
variant occupies the top-right corner. `components/RankUpToast.tsx` listens to the
existing sessionService `rank-up` event, queues distinct rank increases and suppresses
repeat ranks for the current account during this mount. Account changes clear the queue.
The authoritative XP/rank calculation remains the session API and `lib/ranks.ts`.
Cards dismiss after eight uninterrupted seconds, restarting the timer after hover,
keyboard focus or a hidden tab. Close and focused Escape dismiss manually; no focus
is stolen and the workspace remains interactive. A stable polite live region announces
the achievement. English/Spanish copy and rank names follow I18nProvider. Earned rank
remains available in the existing progress/profile views after the toast disappears.

## Compact account navigation

Navbar keeps Menu and the unread count independently operable. The red count
(capped at 99+ visually, full count in its accessible name) opens the inbox directly.
While open, the count becomes a close button. Escape returns focus to the count or
Menu if no unread items remain. The menu links directly to notification history,
even when there are no unread items. Opening Menu alone never opens the inbox.
The avatar always retains its profile link or account menu; guests retain the AuthModal button. Its account
preview opens on hover/focus, stays reachable under the pointer and closes on pointer
exit, blur, Escape or activation. Opening navigation dismisses the preview. The same
account details appear in the menu on narrow/no-hover devices for touch access.
Navigation exposes the current route with aria-current. RankAvatarFrame and lib/ranks.ts
remain the frame and progress owners; no new account requests or data are introduced.

## Timer settings presentation

The settings profile avatar cross stages removal locally. Save settings sends
`removeAvatar: true` to the authenticated `PUT /api/settings`, which clears only
that user's avatar URL. Inline Undo restores the photo before saving; failed saves
retain the pending removal. Avatar controls disable during save. Removing a photo
does not delete the stored image object.

SettingsModal reuses CommunityDialog with the timer-settings variant. Native modal
behavior owns focus containment, inert background, Escape and focus restoration;
its optional backdrop dismissal requires a press and release on the backdrop.
Duration fields retain draft/Save behavior in PomodoroTimer and share validated
API ranges and successful-save persistence through timerSettingsService with the
extension. Mode and auto-start changes retain their existing immediate behavior.
Running timers disable mode changes with a visible explanation. Without Pro, the
mode switch is disabled and the Pro action sits above it. The Pro action
closes settings before opening the existing paywall/signup flow so the native dialog
cannot cover that flow. Saving disables repeat submissions and dismissal until the
existing save callback finishes. Session and entitlement rules remain canonical;
save failures keep the dialog and draft available with localized feedback.

## Ambient audio

`WorkspaceAudio` owns one `useAmbientSounds` mixer across Aesthetic and home, independent of timer state and
panel visibility. AmbientAudio owns one lazy AudioContext, a cached decoded buffer per requested
track and one looping AudioBufferSourceNode per playing track. Decoded PCM gets a
two-second wrap crossfade after trimming 50ms from each edge; looping runs on the
audio clock without JavaScript timers. GainNodes provide independent volume and a
250ms fade-in; stopping pauses immediately. Generation
checks ignore superseded fetch/decode/resume results. Each sound key toggles independently; closing the
panel preserves playback. Leaving the audio scope aborts pending fetches, disconnects nodes, clears buffers and closes
the AudioContext. OS/browser suspension stops sources and exposes explicit resume.
Browser-local preferences restore validated selections and levels without autoplay.
Play saved mix is the explicit resume gesture. Source/playback failures are inline
per-track errors with Retry and never stop other tracks. No files preload until
requested. Master volume multiplies individual levels without changing them.
WorkspaceWindow owns Escape, focus restoration, mobile placement and resizing;
one native master-volume range and aria-pressed sound buttons own keyboard interaction. Runtime browser
and playback verification is left to the user per repository instructions.

## Project journal extension

The user's project-journal specification is implemented by `docs/project-journal.md`,
`prisma/schema.prisma`, and `lib/journal/*Api.ts`; this extension adds server schema and
authorization rules beyond the earlier visual-only redesign.

| Capability | Canonical owner | Source and behavior |
| --- | --- | --- |
| Journal permissions/privacy | lib/journal/server.ts and domain API modules | User specification §§17–19, 28; owner-only writes and public-project gates on every public read |
| Focus attribution | PomodoroSession.projectId, sessionService, lib/journal/stats.ts | Completed WORK/TIME_TRACKING only, existing effective-minute expression, UTC day/week boundaries |
| Journal forms | FormFields, useJournalMutation, UnsavedChangesGuard | Explicit labels and validation, preserve failed inputs, block double submission, safe cancel/delete |
| Journal Select/Listbox | Native select | OS popup geometry intentionally accepted; simple named project/status/type choices, no authored appearance removal |
| Journal Date | Native input[type=date] | OS picker accepted; ISO date values validated on server, UTC attribution |
| Journal feedback | NotificationToast / JournalToast | Existing toast renderer; persistent inline error is also provided |
| Journal images | /api/journal/images | Owner/private or currently published parent gates, no-store; see attachment lifecycle in docs/project-journal.md |
| Feed and microblogs | FeedPage, FeedSidebar, FeedList, FeedPost, PostMedia, FeedComposer, BlogProfile, lib/journal/feedApi.ts | /feed is the blog home; /@username shows one author's timeline. The ordinary profile at /user/[id] has no posts: statistics, wall and recent sessions on one page. Cursor pages of 15 continue on scroll with a visible Show more button; failures stop automatic loading until retried. Quotes, hashtags and focus periods use existing columns, see docs/project-journal.md |
| Public/owner collections | Project, activity and owner lists in JournalLists | URL page parameters, bounded requests, explicit previous/next |

Project create/edit returns to My projects. Private/draft post saves return to My updates;
public publication opens its stable post URL. Profile saves open the new public profile.
Deletion returns to the corresponding owning list; focus sessions survive project deletion.
There is no auto-publication, automatic follower notification, or inferred moderation role.

## Monthly recaps

`WrappedProvider` owns account-scoped loading, history and the global viewer.
`CommunityDialog` owns modal accessibility; `WrappedViewer` owns explicit story navigation.
`MonthlyRecaps` uses a native month input (OS picker ownership) on both statistics pages
and `/journal/monthly`; `/journal/weekly` redirects there. The API validates completed
calendar months. Session completion dates use the browser IANA timezone; snapshots
are immutable and scoped to the authenticated user and first day of the month.

`NotificationToast` owns the monthly-wrapped top-right invitation. Server `notifiedAt`
claims deduplicate delivery across devices; `viewedAt` changes only on explicit opening.
The notification is saved before delivery and stays unread in NotificationsMenu after
closing or timing out the toast. Opening from the toast, message or archive acknowledges
it; failed loads preserve the unread message and offer another attempt. Zero-focus
months do not send notifications. Export includes aggregate metrics only.

## Achievements

Source: user-provided Achievements System brief; implementation rules and deployment
are recorded in `docs/achievements.md`. `lib/achievements` owns definitions, progress,
server evaluation and weekly jobs. Database triggers capture reliable new events.

The public profile previews the three latest unlocked achievements as icon/name buttons.
The disclosure opens the Achievements tab with all unlocked achievements newest first.
The tab, category and optional full-catalog status filter persist in the URL.
The finite catalog renders all matching definitions when explicitly selected;
no pagination or search is needed. Only the account owner receives locked progress.
Manual featuring and reordering are not supported; the details dialog is read-only.
Public responses omit project metadata, task totals, coworker IDs and secret conditions.

CommunityDialog is the canonical details modal; it restores focus to the opener.
NotificationToast groups unlocks and links to the profile. Server claims deduplicate
across tabs; client/server focus state defers notifications during a focus session.
Pending unlocks survive reloads. Loading, failed loading with retry, no-results,
locked, secret and unlocked states are represented explicitly.
Runtime checks remain for the user: do not run builds, the app, tsc or tests.

## Guest profiles and chat access

Source: user request dated 2026-10-06. An anonymous database profile is created only
by starting a timer session through `POST /api/sessions`. Task and habit APIs resolve
existing profiles without creating them; a guest with no profile reads an empty habit
list. Task/habit writes require an existing profile or a registered account.

`Chat` preserves the draft and opens the shared `AuthModal` in register mode when a
guest submits. User-authored messages and typing require a registered account;
`/api/chat/messages` and the socket server verify the author. Timer system activity
and reading chat remain available to guests. A failed message save restores the draft
without broadcasting an unsaved message. Verification remains static per user policy.

Chat posting limits apply per registered author across the general chat and all
rooms. The API accepts up to three posts in ten seconds and fifteen in a minute.
Repeating the same normalized text within a minute also returns HTTP 429 with
`Retry-After`. The composer shows the next send time and lets the author edit
a duplicate immediately. Only fresh, saved posts trigger a live message notice.

## Email registration validation

AuthModal owns sign-up fields and inline, English/Spanish error feedback through
I18nProvider. lib/registrationValidation.ts shares required-field, email, username,
password-length and password-confirmation rules between AuthModal and
app/api/auth/register/route.ts. Username normalization is also reused by lib/username.ts.
The existing minimum password length remains four characters.

The API returns field error codes for validation (400) and occupied email/username
(409), including unique-constraint conflicts during creation. useAuthStore forwards
these errors to the form. Email availability ignores letter case. Invalid submission
preserves values and focuses the first invalid field once inputs are enabled.
Confirmation is required only for email registration, stays masked by default, and is
never stored. Pending submissions disable inputs and block duplicate requests.

## Admin paywall activity

Source: user request dated 2026-10-27; `app/api/admin/paywall-events/route.ts`
uses `lib/admin.ts` authorization before exposing event or account data.
`AdminPaywallEvents` shows opens, checkout clicks and Support Pomo button clicks
(`support_pomo_click`, added per user request dated 2026-10-29) newest first, 50 per page;
the `paywallPage` URL parameter preserves navigation. Refresh and retry share the
Refresh control. Loading, empty, error, expired-session and forbidden states are
inline; requests abort on account/page changes and time out after 15 seconds.
Account identity comes from the verified event token, never a client-supplied user ID.
Registered accounts show username, email and ID. Anonymous accounts show username
and ID. Unauthenticated clicks without profiles show Guest. Deleted registered
accounts show Unknown user. Times explicitly use Europe/Kyiv and copy
follows English/Spanish. The table scrolls horizontally on narrow screens and
reuses existing admin utilities and community buttons without changing tokens.

The compact Navbar shows Upgrade only for signed-in registered accounts without active Pro after
auth loads. Clicking Upgrade records only `navbar_get_pro_click`. Other entry points
still record `paywall_open`. The Paywall activity filter uses `paywallEvent` and resets
pagination. All-time click and unique visitor counts cover all pages. Unique visitors
use verified account IDs or existing guest browser IDs, resolving linked visits to
the same account for counting only. Unidentified clicks count toward total clicks.
Apply migration `20261213200000_paywall_click_visitors` before deploying.
Closing the holiday offer is not recorded, per user request dated 2027-01-02: a view
without a later action already implies it. Older close events stay in the database but
are excluded from the table and the Overview count.

Each event has a Delete action, authorized by the same admin check in the DELETE
handler. CommunityDialog's project-action variant confirms the event's user,
action, page and Kyiv time and warns that deletion is permanent. Cancel receives
initial focus. Pending deletion blocks duplicate requests and dismissal; failures
remain inside the dialog with retry. Requests time out after 15 seconds and abort
on account change/unmount. Success announces deletion, reloads the current page
(the GET handler clamps empty final pages), and focuses Refresh. Deleting an already
removed event succeeds idempotently. Verification remains static per user request.

## Admin Beep messages

Source: user request; `app/api/admin/beep-messages/route.ts`,
`lib/adminRequest.ts` and `prisma/schema.prisma` (BeepConversation/BeepTurn).
The read-only cross-account endpoint authorizes administrators before querying any
transcript or account data and returns private/no-store responses. Owner-scoped
`/api/beep` access remains unchanged. Only already-persisted conversations are
available; unsaved guest messages and pre-persistence chats cannot be recovered.
Provider model, tokens and generation duration are not recorded or inferred.

`AdminBeepMessages` reuses `useAdminData` for timeout, cancellation, stale-response
protection and authentication errors, and existing admin table/controls/tokens.
Full user/reply text is rendered as plain text, with expandable saved greeting and
conversation metadata. Pending turns with an expired/released generation lease are
labelled explicitly without mutating their stored status. Filters and pagination
use beepStatus/beepConversation/beepPage query parameters with #beep navigation.
All turns are newest first; one conversation is chronological. Server pagination
uses 50 turns, clamps out-of-range pages and provides loading/empty/error/retry states.
Dates explicitly use Europe/Kyiv. Runtime verification is user-owned.

## Admin Premium grants

Source: user request dated 2026-10-06; `app/api/admin/pro-users/route.ts` owns
admin authorization and the existing one-month extension rule. AdminReferralManager
accepts a username and a required message (up to 2000 characters) below it. A grant
and its PREMIUM_GRANTED notification persist in one database transaction. An already
lifetime-Pro account receives no new grant or notification.

Pro users offers Revoke Premium with confirmation by username, email and expiry.
DELETE checks admin access and the displayed expiry before clearing Pro. Linked
Paddle subscriptions and future scheduled cancellations stay under billing control.
Revocation marks pending grant notifications read in the same transaction and
preserves user content. The existing announcement refresh detects access changes
in open tabs and refreshes account state when necessary.

PremiumGrantModal is mounted globally for registered accounts and uses CommunityDialog
for focus containment, Escape and close behavior. Its `premium-grant` variant reuses
the Premium purchase header and scenery glass, with a compact width and scrolling body.
It loads the oldest unread grant on
login, window focus, visibility return and every 30 seconds while visible. The message
is plain text with preserved line breaks; fixed dialog copy follows English/Spanish.
Closing acknowledges via the existing owner-scoped notification PATCH endpoint; failed
acknowledgment keeps the modal open with retry feedback. Pending messages survive
logout and offline periods. Requests are aborted and local state resets when the account
changes. Receiving a message refreshes auth to update the displayed Pro status.
Runtime verification is left to the user; no tests, builds, app start or tsc are run.

## Failed Pro payments

`subscription.past_due` ends Pro access while Paddle keeps retrying the charge. For an
account without Pro that still has a linked subscription, Settings asks Paddle for its
state through `/api/paddle/payment-method`. Past due shows Payment failed and Update
payment method, which opens Paddle's page with a freshly requested link. A paid
subscription whose webhook is late shows Paid and Check again.

`usePaymentState` shares that answer across the site; accounts with Pro or without a
linked subscription never request it. While a payment is overdue, PaywallModal shows
PaymentFailedDialog instead of plans, and the navbar replaces Upgrade and the holiday
sale with Payment failed; the holiday popup stays closed. PaymentFailedToast stays in the
corner until closed and returns after 24 hours. It waits for other dialogs and toasts,
and is hidden on Settings and Purchase, which explain the problem themselves.

Checkout repeats the check on the server and returns 402 for a past-due or renewing
subscription, so a second one cannot be bought. If Paddle cannot be reached, checkout
fails instead of risking a double charge. Late `past_due` and `canceled` events of a
replaced subscription do not change the account.

## Changing a Pro plan

Pro members without lifetime access open ChangePlanDialog from Settings or `/pricing`.
`/api/paddle/upgrade` returns the current plan and Paddle's quote for switching a monthly
subscription to yearly. The user sees the price, the credit for unused time, the amount due
and the renewal before confirming. Confirmation sends the displayed amount back; if it no
longer matches, nothing is charged and the dialog shows the new amount. A declined payment
keeps the monthly plan. A free trial keeps its end date and is charged nothing earlier.

Subscriptions that are canceled, about to renew or already yearly, and granted access, only
offer lifetime. Lifetime uses the regular checkout. `activateLifetime` then cancels the old
subscription at once and keeps its ID until Paddle confirms, so webhook retries can finish it.

## Focus project color

Source: user request 2026-10-14; task API and project-color migration enforce that
only root project records store nullable palette keys. ProjectColorPicker is shared
by create and rename. The draft color saves together with the project name, remains
on failure, and resets after successful creation; cancel discards rename changes.
useQuickTasks updates shared options after saving, so project titles and project names
in the timer picker follow the project color; child-task titles keep their normal text
color. API validation and a database constraint reject
independent task colors and unknown palette values. Existing ownership checks apply.
Verification is static; application execution, builds and tsc are excluded by request.

## User connection country

Source: user request 2026-10-26. `/uzerz` displays Country in both existing user
tabs as an emoji flag, with the English country name as its accessible label and
tooltip. `components/CountryFlag.tsx` owns the tooltip (user request 2026-10-27):
hover, keyboard focus and touch/click reveal it; Escape, pointer exit, blur,
scroll and resize dismiss it. A body portal avoids table overflow clipping.
Missing country data leaves the cell empty (user request 2026-10-27).
The value is the last detected connection country, not nationality or residence.
`lib/userCountry.ts` accepts Vercel's country header only on Vercel, preserves
previous values when geolocation is missing, and avoids updating unchanged values.
Email/Google sign-in, registration, auth checks and session starts record it.
Auth responses omit the field; public profile selections remain unchanged.
Apply `20261026120000_add_user_country` before deploying the new application.
Local development has no trusted country header and leaves the field unset.
Runtime verification remains user-owned; no builds, app starts or tsc.


## Account access presentation

Source: user request 2026-10-27. AuthModal uses CommunityDialog's `auth` variant for
native focus containment, inert background, Escape, backdrop dismissal and focus
restoration. Email fields are visible immediately beside the existing Google option;
login/registration switching remains in the footer. The existing auth store, Google
redirect and shared registration validation remain canonical. Pending email/Google
submission disables form controls, mode switching and dismissal. Field errors keep
the entered values and focus the first invalid field. English/Spanish labels follow
I18nProvider, including the conjunction in the existing registration terms copy.
Visual tokens and rendered-scenery detection follow DESIGN.md and appearance.css.
Verification is static; app execution, builds and tsc remain user-owned.


## Administration navigation

User counts (`#user-counts`) shows registered, anonymous and combined totals.
Registration conversion is registered / combined totals × 100%, using the same
selected creation period and current account status. Display one decimal place,
or a dash when the total is zero or unavailable. The formula is visible; supporting
copy distinguishes this account share from a visitor-to-registration funnel.
Source: user request; `prisma/schema.prisma` User.createdAt/isAnonymous and
`app/api/admin/user-counts/route.ts`. The endpoint applies `authorizeAdmin` before
queries and disables caching. Counts use current account status and creation
dates, exclude deleted accounts and visitors without a User record, and do not
claim historical registration-conversion dates. `usersMonth=YYYY-MM` or `all`
persists in the URL; default is the current Kyiv month. Previous/next arrows
change the month across year boundaries; in All time they step from the current
Kyiv month. Kyiv month boundaries account for DST.
The native month picker accepts OS-owned locale/geometry/keyboard behavior;
clearing it or pressing All time restores totals. `useAdminData` owns loading,
timeout, cancellation, errors, retry and stale-response protection. Verification
of runtime behavior remains user-owned; no build, project start or tsc is run.

`components/admin/AdminShell.tsx` owns the shared admin navigation and headings.
`app/admin/page.tsx` handles the original hash sections. Overview, referrals,
users, support, and events are separately addressable sections; browser history
restores selection. Existing `paywallPage` links still open activity, and pagination
preserves `#events`. Referral, Premium, and support panels remain mounted when
hidden to preserve drafts and expanded data. Activity mounts on first visit and
then retains state. `AdminReferralManager` remains the owner of existing referral,
Premium, support, and toast workflows; `AdminPaywallEvents` retains pagination,
request cancellation, error recovery and the shared CommunityDialog confirmation.
API permission and mutation policies remain owned by `app/api/admin` and
`lib/admin.ts`. Overview counts reuse those responses; unavailable counts show a
dash, and Refresh overview retries loading. No new billing or authorization rules.

## Administration retention

`/admin/retention` uses the same guarded layout. `/admin#retention` opens that
route too. The read-only `/api/admin/retention` endpoint checks `authorizeAdmin`
and returns only aggregates from a repeatable-read snapshot. The date filter
defaults to 56 complete Kyiv days and allows up to 180. The URL preserves
`start`, `end` and the current profile group in `audience`.

The first successful focus completion in saved history is D0. Completed work
and completed or manually stopped trackers with positive recorded time qualify.
The filter selects D0 dates. Returns can fall after the filter ends, through
yesterday. Each profile counts once per completion day. Exact days, 2+ and 3+
days in D0–6, and any return in D7–13 each require their full window. The
preceding comparison period uses matching observable entry dates per metric.
Daily and Monday-based weekly totals use summed numerators and denominators.

New profile activation separately groups by profile creation and observes
the first seven calendar days, including profiles without a timer. Weekly
activity covers everyone during the seven days through the selected end date
and the seven days before them. A reactivated user focused before both windows
and skipped the earlier one. Guest upgrades preserve history and move into
Registered. Room and project links on successful sessions and authored messages
on D0 define overlapping groups. The timer-only baseline has none of these.

## Administration community data

On `/admin` and its nested routes, the workspace timer and floating timer are
unmounted. After access is granted, the admin tab observes live statistics
without registering a user or guest presence. Other workspace tabs keep their
own presence and timer connections.

Sources: `prisma/schema.prisma`, `app/uzerz/page.tsx`, `lib/sessionStats.ts`,
`hooks/useSocket.ts`, `store/useConnectionStore.ts`, and `lib/admin.ts`.
`lib/adminRequest.ts` applies the existing token and admin allowlist checks before
any new query. `/api/admin/overview` returns aggregate counts without caching.
Registration counts exclude anonymous accounts and use `User.createdAt`, matching
`/uzerz`; the schema has no separate guest-to-registered conversion timestamp, so
these are account-creation cohorts, not a reconstruction of conversion events.
Today/month-to-date boundaries are Europe/Kyiv local midnights resolved independently
for DST. Session starts include all types/statuses; paywall, wall, and habit counts
cover all currently stored records. Habit counts include archived habits.

`/api/admin/data` is a read-only POST to accept long presence-ID lists without URL
limits. It validates the list, account filter, page, and presence input after admin
authorization. Results use explicit field selection, newest-first stable ordering,
50-row pagination and clamping after deletions. It exposes no credentials. Presence
IDs are a filter from the existing live feed, not authorization. Anonymous socket
connections without IDs in that feed remain a separate count.

`components/admin/useAdminData.ts` owns cancellation, timeout, stale-response
protection, session-sensitive invalidation and manual retry for the new read-only
surfaces. Tables have loading, empty, error, disconnected and pagination-boundary
states. Keyboard-focusable horizontal scroll regions preserve all columns on mobile;
full messages wrap without truncation. User profiles use `userProfileHref`.
`CommunityDialog` and existing mutation owners are unchanged. Runtime verification
is left to the user; only source syntax and diff checks are performed.

New visitors keeps the first visit, including its IP, country and entry page,
and charts these records over the last 30 Kyiv calendar days, including today.
The chart uses the table's referrer filter across all pages and includes zero-count days.
Visits remain in the list after guest profile creation, registration and sign-in. `/api/visits` records
one initial pathname per browser's existing anonymous ID, excluding query strings and
fragments. A local anonymous ID alone is not a persisted anonymous profile. Country
uses the existing trusted Vercel geolocation owner; unknown IP/country stays null.
`lib/guestVisits.ts` serializes tracking and conversion per identity. VisitorIdentity links the
profile and marks the visit as converted so the Conversions report counts the profile once.
Password and Google auth link the cookie and supplied anonymous ID. Creating a guest
profile in ensureAnonymousUser links its ID to the visit. Tracking failure
does not block product use; the client retries server/network failures twice. Admin
reads remain protected by authorizeAdmin and use the existing table pagination and
manual refresh, with no IP-based merging of separate browsers.

The Account column (per user request dated 2027-01-02) names and links the profile from
VisitorIdentity.userId. Registered and Became guest describe the account's current type, so a
guest who registers later changes to Registered. An account created before the visit shows Signed
in to existing account. A converted visit without a surviving link shows Account unavailable, and
an unconverted visit shows No account.

The user's November 3, 2026 request extends the same visit with available browser and
device metadata. `lib/visitorDetails.ts` owns bounded server normalization and
conservative browser/OS/device inference from UA and low-entropy Client Hints. The
tracker snapshots browser-exposed locale, timezone, display/viewport, pixel density,
touch, reported logical processors, approximate RAM, connection class/data saver,
cookie availability, DNT/GPC signals and display/motion preferences. Unsupported
capabilities are null, never guessed. Browser versions may be reduced, Windows NT
versions are kept as reported, and device classes are estimates, not hardware models.
Referrers keep only HTTP(S) origin/path, dropping credentials, query and fragment.
GuestVisit.details retains the first snapshot across account transitions. Existing records remain readable with null
details. AdminVisitorDetails reuses the native disclosure pattern from Beep messages
and the shared admin definition-list styles, with keyboard focus and an explicit
Not recorded state. No new permissions or external enrichment services are requested.

The November 3 visitor deletion workflow remains available in New visitors.
`DELETE /api/admin/visitors?id=…` authorizes via authorizeAdmin, validates the identity,
and shares the tracking/conversion lock. It deletes the visit and all metadata while
retaining the consumed identity marker, preventing recreation on reload or delayed
requests. Repeated deletion is idempotent. The visitor table reuses Paywall activity's
CommunityDialog project-action confirmation: named IP/path/Kyiv time, permanent-removal
copy, Cancel initially focused, pending dismissal/repeats blocked, 15-second timeout,
abort on unmount/account change, and inline retry errors. Success announces deletion,
refreshes the existing server-clamped page and focuses Refresh. No migration is needed
for manual deletion; runtime verification stays with the user.

The November 13 request extends deletion to persisted anonymous accounts in
All users → Unregistered. `DELETE /api/admin/users` reuses `authorizeAdmin` and
atomically filters `user.deleteMany` by ID and `isAnonymous: true`, protecting an
account converted to registered before the mutation. Registered targets return 409;
missing accounts succeed for idempotent retries. Related data follows the cascade /
set-null rules in `prisma/schema.prisma`, including deletion of owned rooms.
`AdminDeleteDialog` is the shared confirmation and request owner for visits and
anonymous users; it keeps the existing cancellation, focus and error contract.
Success refreshes the directory and clamps its page after the removed row.
No schema migration is needed. Runtime verification stays with the user.

Primary overview metrics use `useConnectionStore.totalOnlineCount` only while
connected, and `/api/admin/overview.todayAnonymous` counts currently anonymous
accounts created today in Kyiv. Converted guests are classified as registered
accounts; anonymous connections without persisted accounts are not new-account
creations. Paywall activity retains its explicitly labelled all-recorded scope.

`AdminOnlinePanel` reuses the socket store and `useAdminData` below the overview's
primary metrics. The existing admin data endpoint's online `compact` mode selects
only identity fields, avoiding session-statistics queries. It retains admin checks
and pagination limits. The preview shows at most 50 names with a total and a link to
all online accounts; disconnected presence never renders stale account names.

The Online users navigation section and its overview links have been removed at the
user's request. Live users remain in AdminOnlinePanel, with Previous/Next pagination
and clamped pages from the existing read-only endpoint. CountryFlag's optional admin
variant keeps its existing keyboard/Escape/hover behavior and portals inside the admin
shell. Habit statuses retain text alongside semantic colors. Wall author and recipient
remain distinct profile links in one cell; the arrow has an accessible “to” equivalent.

## All metrics records

`/api/admin/metrics` uses authorizeAdmin and read-only aggregate queries over users
and pomodoro_sessions. Prisma UTC timestamp-without-time-zone columns are converted
to Europe/Kyiv before calendar grouping. Registered totals exclude current anonymous
accounts; registration records use account createdAt, with the existing guest-conversion
history limitation. Timer records include every stored session type and status;
unique timer users count distinct userId per Kyiv day, including persisted guests.
Only current stored records contribute; these are not immutable historical snapshots.
Ties select the most recent period, and an empty dataset yields null record cards.
Aggregation runs in PostgreSQL rather than downloading session history. The endpoint
is uncached and loaded only for All metrics. The overview remains available, while
All metrics reuses its current-statistics cards without its online-user list.

## Anonymous presence

Admin overview counts distinct users with unexpired active or paused socket timer
sessions across every room, including guests, plus online members of active public
Focus Friends pairs during work and breaks. The count deduplicates user IDs across
both sources. Disconnect shows an unavailable
value. Month-to-date new users counts all User records by creation date, including
anonymous profiles, using Europe/Kyiv boundaries; visitors without profiles are
separate. Monthly registered remains a separate metric with isAnonymous: false
and the same month boundaries. New visitors filters exact saved referrer URLs server-side before count
and 50-row pagination. Missing, null or empty referrers match Direct / unknown;
Any referrer (not empty) matches every other visit.
The Account filter (per user request dated 2027-01-02) offers converted visits (visitors who became
a guest, registered or signed in, including those whose account is now unavailable) or Registered only,
which matches the Account column's Registered status. It applies to
the count, rows, landing pages, operating systems and daily chart.
The Accounts table below the chart counts Became guest, Registered and Signed in to existing account
across all pages for the selected filters, using the Account column's rules. Share is of all matching
visits; Account unavailable appears only when it is not zero.
An optional period (per user request dated 2027-01-02) uses inclusive Kyiv calendar dates and
defaults to all time. It filters the count, rows, landing pages, operating systems and daily chart
together with the referrer. Without a period the chart covers the last 30 days; with one it covers
the chosen dates, starting no earlier than the first recorded visit. Invalid URL dates send no request.
The labelled native select accepts OS-owned popup behavior. Its options cover all
current saved visits independently of the selected filter and page. The URL owns
visitorsReferrer, visitorsAccount, visitorsStart, visitorsEnd and visitorsPage; filter changes reset page 1 and preserve sibling
parameters and the section hash. Authorization, no-store responses and stale-request
cancellation keep the existing admin owners. Runtime verification is user-owned.

Admin latest user activity uses `/api/admin/recent-users`, guarded by
`authorizeAdmin`, to count currently registered accounts with `lastSeenAt` within
the trailing 7 or 30 times 24 hours. Unknown and future timestamps are excluded.
This is recorded presence (connection/disconnection), not a measure of completed
work or a continuous heartbeat. Existing historical gaps remain unknown.
`AdminRecentUsers` reuses `useAdminData` and admin table/filter/pagination styles;
the URL owns period and page, period changes reset the page, and the server clamps
pages to the available results. Results use 20-row pages, deterministic descending
last-seen/ID order, profile links, Kyiv dates, and private no-store responses.
Source: user request for recent active users with 7/30-day filters; existing
`User.lastSeenAt` and socket presence updates. Runtime verification stays with the user.

Source: user request dated 2026-10-29. Socket presence snapshots include anonymous
IDs alongside registered IDs; the shared connection store exposes both for online
indicators and admin lists while keeping registered and guest counts separate.
Guest last seen uses the existing User.lastSeenAt field, updated on first connection
and last disconnection (including stale-connection cleanup). Updates never create
profiles; historical missing timestamps remain unknown until a new visit.
No schema changes or migrations. Verification is static per user instructions.

## Walking companion ownership

Beep interaction logging: `lib/beepEvents.ts` owns nonblocking client delivery;
`lib/beepEventTypes.ts` owns stable action and onboarding-step names. TomGuide,
WalkingCompanion and BeepChat tag their existing buttons; the shared capture handler
records only the nearest logging surface to prevent nested chat duplicates.
Send/retry are recorded on accepted submission, including Enter. Disabled controls,
hover, text-field input and automatic step progression do not emit button events.
`useBeepTour` records highlighted control presses with the current zero-based step;
the admin table shows one-based step numbers and names. Escape close is explicit.

POST `/api/beep/events` validates bounded allowlisted data, rejects cross-origin
browser requests, applies bounded process-local throttling and stores `BeepEvent`.
Identity is server-derived from a verified token and account lookup, including
anonymous accounts; unsigned guests have no account ID. In-memory random visit IDs
group interactions until a full page reload, including account transitions in that
visit. No messages, names entered in forms, query strings or IP addresses are stored
in these records. Event UUIDs deduplicate delivery; collection is best-effort and
does not block interaction or retry failed requests. Process-local throttling is not
a distributed quota. This is client-reported analytics, not an audit of trusted actions.

`AdminBeepEvents` reuses `useAdminData` and admin table/filter/pagination styles.
`/api/admin/beep-events` authorizes admins before all queries, returns 50 rows per
page ordered by server creation time/id, supports surface and visit filters, and
disables response caching. Filters/page are URL-backed; timestamps use Europe/Kyiv.
Loading, empty, error, refresh and pagination states follow AdminBeepMessages.
Migration `20261101130000_add_beep_events` must be deployed before collection.
Runtime/build/typecheck verification remains user-owned.

`companion/TomGuide.tsx` owns Tom’s first-visit introduction and on-demand FAQ.
Five non-modal speech cards can be skipped, closed or replayed; the first appearance
waits for model readiness, an idle timer, a visible document and no modal. It never
steals focus. A versioned browser-local seen flag is optional; memory prevents repeat
introductions during the mounted visit if storage fails. Ask Tom is always available
through the companion controls, including after rendering errors or hiding the model.
FAQ answers are maintained local English/Spanish guidance, without a chat backend.
Timer/Rooms links use existing routes. Speech is viewport-clamped with internal
overflow; explicit close/Escape returns focus to Tom’s trigger, manual Help focuses
its heading. Live regions announce steps/answers. Roaming pauses during guidance.
No timers, tasks or room data are changed by the guide. Manual checks: first visit,
repeat visit/reload, skip/replay, FAQ topics, keyboard/Escape, locale, narrow viewport,
active timer/modal deferral and unavailable storage/WebGL.

User request: replace the character with `beep_pomo.json`. `LottieCompanionScene.ts`
owns JSON loading, SVG playback and cleanup. Loading/import/render failures expose
the existing localized retry; retries remount the artwork. The artwork is 144×144 CSS pixels (half its previous size). Hover or keyboard
focus shows the happy expression; leaving/blur restores neutral eyes. Hearts are
gated by the same interaction. The speech bubble is visible only while TomGuide
is open with text. Reduced motion still responds to expression changes.
The display name is Mr. Beep throughout English/Spanish copy and accessible labels.
The ambient loop applies outside work and rest. `BeepWorkScene.ts` owns local SVG furniture,
standing posture and shoulder-driven typing with the original arm layers. A running focus/time-tracking session shows a
desk and laptop with a 450ms furniture transition. There is no chair or added footwear;
the source body remains upright. The laptop screen faces Beep; its rear lid faces
the viewer. Pause/stop clears the desk; a running break uses heavy eyelids and slow
sleepy blinking. Target movement waits for the desk to clear; pickup hides furniture
immediately. Reduced motion snaps to a static standing work pose without typing. Preferences and internal
component identifiers remain unchanged.
`useTimerStore` remains the source for status and focus-time roaming deferral.
`WalkingCompanion.tsx` retains normalized movement, optional local visibility/position
preferences, pointer-captured dragging, arrow-key movement, target selection and
non-modal controls. Escape restores pickup position; pointer cancellation, lost capture,
blur and hidden documents release the grip. Carrying adds a small tilt. Guidance pauses
roaming. Existing English/Spanish controls, pixel tokens and layers remain in use.
Reduced motion freezes playback and disables roaming; hidden documents pause playback,
and hidden/unmounted instances dispose the renderer. Obsolete 3D/pixel renderers, model-generation scripts, Sprite Fusion metadata and its local environment key have been removed. Shared pose types live in `companionTypes.ts`; only beep_pomo.json is retained. No API/schema/auth changes. Manual verification: JSON load/retry, Hide/Show,
movement/drag/keyboard, timer status, guidance, narrow viewport and reduced motion.
Runtime/build/typecheck verification deferred per the user's repository instructions.

Mr. Beep reactions: `BeepReactions.ts` attaches expression overlays to the source
head so they track all poses. Priority: pickup surprise, completion/hover happiness,
break heavy eyelids/long blinks, focus softly rounded eyes, neutral. Text visibility drives mouth motion
and the speech bubble; no text means no talking motion. A timer-owned monotonic
`completionSequence` increments in `completeSession` only. The companion subscribes
to changes and schedules one 2.4-second leave-desk/arms-up/happy reaction per completion; no initial
replay and no cancellation reaction. Hidden-tab completions do not replay. Pickup
interrupts the jump and hides furniture. Breaks disable automatic roaming; manual movement remains available. Reduced motion keeps expression changes, snaps poses,
and replaces the sequence with a static happy face and raised arms; typing and mouth motion are disabled.
Runtime, build and typecheck remain deferred per user instructions. Manual coverage:
start/pause/resume/complete/cancel, auto-start break, drag/drop during work/rest/jump,
hover, guide open/close, reduced motion, hidden tab and Hide/Show.

Completion choreography: clear furniture during the initial 450ms and shift the
character back during 550ms; then raise both source arms at the shoulders, smile,
and make a small hop. Lower arms and restore position during the final 450ms.
Starting the next session waits for this reaction to finish before returning to work
or sleepy break state. Cancellation does not celebrate; pickup interrupts the sequence.

Arm continuity: the original left/right Lottie arms stay visible in all poses.
Work rotates those layers inward at their source shoulders; typing adds a small
angular motion, disabled for reduced motion. Completion raises the same layers.
Furniture contains no substitute arms/hands. Desk and laptop remain in front of the
character so normal occlusion is preserved, without detached hand translations.

Animation preview controls have been removed; the chat settings disclosure exposes
only wandering, animation and Hide companion. Timer state remains unchanged by
these preferences.

### Mr. Beep interactive introduction

User request: the first encounter explains timer, project and task creation through
movement, pointing and clickable highlighting. The introduction focuses on projects
and tasks, without a timer step. TomGuide/useBeepTour own progression;
ProjectList, useQuickTasks and taskService own all records and validation.
Welcome → click Tasks (Menu first on mobile)
→ name and save a project → name and save its nested task
→ task play/dropdown → guest registration → Sounds → Your Progress → Daily Goal
→ Habits → Work History → Chat → finish.
Task selection highlights both real controls and never requires starting a timer.
Next is always available, including Tasks/project/task steps; each tool button also
advances. A successful project/task save advances automatically, but is optional
when exploring through Next. Click tracking uses capture before mobile-menu removal,
then advances on the following frame. The registration target is intercepted to
open the existing registration dialog without navigating an anonymous profile.
Native open dialogs suspend the guide and prevent Escape from ending the tour.
The primary picker target owns bubble placement; footer actions remain visible.
Guests may open registration or continue without registering; registered accounts
skip that step. Registration uses Navbar’s AuthModal register variant. Mobile menu
opening alone does not advance a tool step.
Creation advances only after a submitted form produces TASK_CHANGED_EVENT with the
expected parent. Failed saves retain drafts and the current step. The new project's
expanded form is targeted by its ID. No sample records or automatic timer starts.
Outlines follow real controls through window movement and viewport resize; the
bubble never traps focus, yields to modals and uses a polite live region. Escape
closes the guide outside a modal. Reduced motion skips travel and pulse but keeps
static pointing. Replay uses Ask Mr. Beep → Show me around again on the home route.
The existing local first-meeting preference is preserved.

### Mr. Beep GPT conversation

User request: connect GPT so Beep can answer website questions and converse freely.
BeepChat → POST /api/beep/chat → server-side Responses API. API keys remain on the
server. The server supplies the website knowledge base and minimal normalized page/
locale/device/timezone context; registered/Pro flags come from verified identity.
Registered accounts also receive the bounded server-derived profile/activity summary
from lib/beepPersonalContext.ts: name/description, joining date, XP/streaks, recorded
activity, today/7/previous-7/30-day focus totals and three recent focus records.
All queries scope to the verified JWT identity; email, passwords, IDs, billing data
and full history are excluded. Profile/task strings are untrusted data. No action
tools are included. Guests may converse with stricter
rate limits. Bounded process-local quotas are not a distributed spending guarantee.
Send locks duplicate submission; Stop/close/account switch aborts pending work.
Failure preserves the user's message and offers retry without duplicating it.
Enter sends, Shift+Enter inserts a newline, IME composition does not submit.
The chat footer has no AI/provider disclosure, per the owner’s request; text is
rendered without executable markup. Close uses a transparent, borderless button
with a thin cross, preserving a 44px target and keyboard focus styling.
The compact chat grows with right-aligned user bubbles and left-aligned Beep text,
up to 420px of internally scrollable dialogue and a viewport-clamped 560px window.
A single composer replaces greeting/suggestions/navigation/tour replay controls.
Responses stream incrementally without Thinking text; a cursor marks the active
reply. Stop retains received text; retry replaces a partial assistant reply while
keeping its user turn. Scrolling away from the bottom pauses automatic following.
Authenticated dialogues persist in owner-scoped database records. Closing keeps
the current popup dialogue; reload/account change clears popup selection but saved
records remain available through /beep. Unsigned visitors use memory-only chat.
No transcript is written to localStorage.
No fabricated fallback answer is shown for missing API configuration. Onboarding
and its Next controls remain independent. Runtime verification is user-owned.

The character button opens chat on click, Enter or Space. A 280ms primary-pointer
hold starts carrying with pointer capture and suppresses the subsequent chat click.
Escape, pointer cancellation and lost capture cancel placement; blur/hidden document
release the grip. Pending holds are cancelled on these interruptions and unmount.
Arrow keys and the existing Move control remain available. Chat close restores focus
to the character when opened there, or to the controls trigger otherwise.
Manual placement sets a persisted home position. Idle wandering moves at 125px/s
inside an ellipse of 320px horizontal and 140px vertical radius around that fixed home,
clamped to viewport bounds; wandering never shifts home. Move and keyboard placement
also update home. The introduction teleports directly to highlighted controls,
independently of walking speed and desk transitions, and points on arrival; it returns
home afterward. Work, breaks, interactions, guidance and reduced motion still defer
roaming.

Beep surfaces use the shared rendered-scenery glass variant, including the global
chat/guide and companion controls. Theme switches update CSS immediately without
remounting the chat or resetting its transcript/draft. Forced-colors mode retains
normal system-operable surfaces rather than translucent scene colors.

### Mr. Beep arrival message

TomGuide owns a text-only clickable welcome on the home page, once per registered
account per mounted visit. It waits for authentication, model readiness, an idle
timer, visible tab, no modal and the completed first-visit tour. It never steals
focus or interrupts existing dialogue. GET /api/beep/chat authenticates identity,
limits requests and generates localized text through the configured OpenAI model
using a fresh server summary. Failure silently leaves the existing chat available. Click opens
chat with the welcome as the initial assistant turn and focuses input; Close/Escape
dismisses. Account/navigation changes cancel requests and prevent stale welcomes.
The welcome uses existing glass/tokens, 44px click targets, viewport clamping and
reduced-motion behavior. The arrival note auto-dismisses after 20 seconds; changing
to dialogue cancels the timer. A signed, account-bound HttpOnly browser cookie
stores only the previous greeting/timestamp for variation and warm return copy
after at least three days. This is a gap since this browser’s last greeting, not
verified site absence. Invalid/other-account cookies are ignored; no personal
summary is persisted. Cookie signing uses a key distinct from authentication JWTs.
Failure, identical or incomplete model output silently suppresses the note.
A generation costs API tokens, shares the global model quota and has a 30s server
and 35s client timeout.

Beep greets as a friend, without questions, advice, productivity nudges or calls to
action. Fresh activity informs tone, not a progress review. Casual chat is not
steered toward work; planning or next steps are offered only on explicit request.

### Saved Mr. Beep conversations

Canonical owners: BeepChat for streaming/composer behavior in popup and page variants;
lib/beepConversations.ts for transaction/revision/lease/idempotency; /api/beep for
authenticated storage and retrieval; app/beep/BeepHistory for list/detail views.
/beep lists chats in stable updatedAt/id order, 30 per page. /beep/[id] opens
30 recent turns and Earlier messages loads older turns without replacing recent
ones. New conversation creates a record on the first accepted user message; the
first message names it. Popup close/reopen retains the current chat; its history icon opens the list.
The header has no new-chat action. The index is a full-width list, and selected
chats open on their own detail route, without a sidebar. Page submission requires
an existing loaded conversation; the page cannot create a new chat. Navigation and private
page patterns follow PersonalNavigation/Navbar/AuthModal. No new dialog/toast owner.

Owner identity always comes from a verified token and existing account. A foreign
chat ID returns 404. Pending user turns are saved before provider generation;
partial replies are checkpointed and final replies saved before done is emitted.
Turn IDs deduplicate retries; only the last unfinished turn can be regenerated.
Completed requests replay without another provider call. Revisions and expiring
database leases prevent cross-tab/process overwrites; stale finalization fails.
Reload is explicit recovery for conflicts/save failures. Leaving during generation
aborts the request; persistence does not imply a background job. All model context
is loaded from this conversation's own bounded recent records.

The list has loading/empty/error/expired-auth/load-more states; the conversation
has loading/not-found/error/locked/streaming/stopped/retry/earlier-message states.
Account changes remount private page data and clear popup state; late responses
are discarded. Native links retain route/back behavior. Both mobile and desktop show either the list or the selected conversation,
with a Back control to return to the list. Stop, IME input, Enter and
Shift+Enter keep the shared composer contract. Runtime verification remains user-owned.

Beep history/detail routes now share the product scenery and canonical glass-panel
adapter in AppearanceProvider/appearance.css, including forced-colors fallback.
No independent scenery renderer, theme state or token palette is added.

Beep history loading now uses matching list-row and message/composer skeletons
instead of visible Loading text, including authentication and additional list
page requests. Existing rows remain visible during pagination. A localized status
and aria-busy communicate loading while decorative bars are aria-hidden. Reduced
motion follows the shared personal-page skeleton owner; forced colors use system
colors. The visible Beep page heading is omitted; a screen-reader h1 is retained.

Automatic Beep onboarding is only for unseen guests after authentication resolves.
Registered accounts never start the tour, regardless of the browser seen flag;
registering/signing in during a tour stops it and clears its targets. Personalized
arrival messages remain independent and do not require a completed guest tour.

Beep companion is not mounted on `/admin` or its nested routes; this also excludes
its chat, onboarding and arrival requests. The admin Beep messages section remains available.
Beep companion availability: min-width 720px. matchMedia controls mounting and
reacts to resize; unmount disposes animation, cancels pending holds/requests and
removes guide targets. Mobile never starts companion onboarding or welcome
requests. Saved chat list/detail routes remain usable. The chat header owns a settings disclosure with exactly two native checkboxes
(wandering and animation) and Hide companion. No corner launcher or placement/
preview controls are rendered. Drag and arrow-key placement remain available.
Preferences apply immediately and persist in the existing browser key; system
reduced motion takes precedence. Hiding unmounts guide/chat and artwork.
Escape closes settings first and restores its icon's focus; chat close restores
character focus. The disclosure closes with the chat.


First Beep encounters use the shared English/Spanish introduction from
`lib/beepIntroduction.ts` in both guest tour step zero and the registered arrival
without signed welcome memory. Beep introduces himself, says he lives here now
and explains that users can chat and ask questions. Later arrivals retain their
existing personal greeting. First-arrival detection remains browser-local.

Mr. Beep visibility: Settings → Show Mr. Beep toggles the same browser-local
visibility as chat → Hide companion. `useCompanionStore` owns the live state and
hydration; writes preserve the other companion preferences. The native checkbox
applies immediately without Save settings. Disabling unmounts artwork and chat;
re-enabling restores artwork without reopening the previous chat. Mobile may change
the preference, while the companion still mounts only from 720px.


Beep account persistence supersedes browser-only preferences for registered users:
CompanionPersistence is the canonical hydration/synchronization owner; the
owner-scoped preferences API persists visibility, wandering, animation and home
position. First use imports local values only when no server record exists.
Changes apply immediately, pending patches are cached per account, requests serialize
and retry on network restoration/focus. Settings exposes failed synchronization.
Mobile settings synchronize without mounting the companion. User/account changes
cancel prior requests. Guests remain local. See docs/beep-ai.md for the memory,
language, ownership, concurrency and migration contract.

### Public project pages

Source: user public-project request; prisma/schema.prisma, lib/journal/projectApi.ts,
projectSocialApi.ts, projectOverview.ts and the existing journal authorization rules.
- `/projects` offers Make public project; `/projects/public/new` selects an owned
  root Task or creates one atomically with its page. One page per work project.
  The work-project edit dialog opens that flow with the project selected; existing
  pages redirect to their editor. Legacy unlinked journal pages remain editable.
- ProjectEditor owns first-field project selection, logo/cover uploads, description,
  start date, visibility and optional public task names. Native select/date popups
  accept OS geometry/keyboard behavior, as in the existing journal editor.
- FormFields, ImageAttachments, useJournalMutation, Feedback, JournalToast and
  UnsavedChangesGuard remain canonical. Pending writes lock the form; errors keep
  the draft. Public saves open the resulting page; private saves return to projects.
- PublicProjectView uses URL section/page navigation. Blog pages contain 12 posts;
  tasks 20; timeline 20. FollowButton has a project variant; post likes/comments
  reuse PostInteractions and the existing owner/author checks.
- Public reads require PUBLIC, including cover/logo, follows and view registration.
  Task names require explicit showTasks; aggregates remain public with the page.
  Hiding a project hides its posts/assets and excludes them from feeds.
- Visits count after client mount, once per UTC day/account or browser cookie,
  excluding authenticated owners. Server prefetch/metadata do not increment views.
  Views are a deduplicated counter, not a bot-proof unique-person metric.
- Deleting a page deletes its blog/social records, preserving work tasks/sessions.
  Deleting the work project detaches the journal page without deleting its posts.
- Runtime/browser checks, builds and tsc remain user-owned for this task.


## Project task tree

Source: user request for project → tasks → locally stored subtasks.
`ProjectMap` keeps the public `showTasks` gate and existing task pagination.
`ProjectSubtasks` allows only the signed-in project owner to add and check subtasks;
versioned localStorage keys include account, project and task IDs. Local completion
has no effect on server tasks or project progress. Each mutation reads the latest
stored list; storage events refresh other tabs. Invalid/inaccessible storage shows
an inline error and is never silently replaced; failed additions keep their input.
Visitors cannot see the owner's browser data. English/Spanish labels, journal
buttons, native checkboxes and pixel runtime tokens remain canonical.

The task tree opens in CommunityDialog's full-screen `task-tree` variant, with its
own dark palette per the reference. Escape/close returns to `?tab=overview`.
Background scrolling is locked only for this variant; native modal behavior owns
focus isolation. The canvas owns both scroll axes and keeps project → task →
subtask geometry on narrow devices. Task pagination is inside the dialog.


Backgrounds shows the gallery in its scrollable panel with localized labels and
lazy-loaded thumbnails. Pocket Garden Night, Studio, Brutalism, Neobrutalism,
Windows 95, Deep Survey and Moonrise have bundled backgrounds available through their
theme cards. Pro members can also select Picton at dusk in Backgrounds without switching to Moonrise. Selecting Neobrutalism updates the theme immediately and applies Tomato Print after it
loads. Special Themes shows loading and retry feedback. Previously saved
background values still restore. Selection retains the native radio group,
appearance store and entitlement checks.


## Timer across navigation

PersistentTimerProvider owns the single PomodoroTimerRuntime in the root layout.
TimerSlot registers a page target and its presentation options; leaving that slot
keeps the runtime, session synchronization, completion and picture-in-picture alive.
FloatingTimer is visible only while a session exists, including pause; before start,
after stop and after completion it is hidden. It shows the shared countdown (or elapsed tracking time), pause/resume
and stop through the existing timer actions. Its link returns to the originating
route and query. Pages with a full timer omit the corner duplicate. Direct entry
to other routes restores account sessions through the existing useSessionRestore.
The floating runtime leaves those pages' document titles to their route metadata.


## Room directory and multiple memberships

Source: user request dated 2026-11-10; `/api/rooms`, `/api/rooms/[id]/join` and
RoomMember's roomId/userId composite uniqueness in `prisma/schema.prisma`.
Navbar Rooms links and `/rooms` open the directory without redirecting to a current
or joined room. My rooms precedes the discovery grid; ownership or API isMember
places a card there, with a Joined badge and Open room action. Discovery excludes
these cards. Open room navigates without selecting a workspace; Set as workspace
selects the workspace in place through useRoomStore without joining or navigating.
Every room card stretches its native title link over the card to open the room
without joining or selecting a workspace. Open room is available in both grids;
footer actions remain independently interactive above the link. Joining requires
the separate Join action.
Global remains a wide workspace banner above discovery, using the same
Set as workspace / Selected labels and selected state.
The running-session
guard remains authoritative; blocked activation buttons are disabled and reference
a visible localized explanation. Membership in other rooms is retained
when creating or joining rooms; no count limit exists in the API. Existing creation
Pro gating, authentication and private-room invitation permissions remain in force.

The selected room and Global banner show a green Active workspace badge at the
top and a stronger growth-color outline. Room descriptions remain independent of
selection. Workspace buttons read Set as workspace / Selected.

## Room profile editing

`RoomProfileFields` owns descriptions, avatar/background pickers, previews and removal
in create and owner settings. `lib/roomProfileServer.ts` validates descriptions and
raster files (JPG/PNG/WebP/GIF, 2 MB each); uploads happen on explicit save, and failed
database writes clean up newly uploaded files. Existing room APIs own read access and
owner-only edits. Multipart saves preserve existing images when omitted; empty image
fields clear them. Failed saves preserve drafts; successful create opens the room,
and successful edit updates the header and closes settings. Images use the existing
public Vercel Blob store, like profile avatars; room metadata retains room access checks.

## Workspace calendar

- Source: user request for an additional calendar tool, explicitly excluding Google
  and Outlook connections. WorkspaceCalendar owns local events; lib/calendar.ts
  owns validation of stored records, local date keys and overlap layout.
- WorkspaceWindow remains the non-modal window owner. Closing retains the mounted
  editor draft; explicit Cancel discards it. Save validates title, date and positive
  same-day duration, focuses invalid fields and returns to the selected event day.
- Local writes happen only after successful storage reads and preserve unrelated
  events from other tabs. Storage failure retains the editor and reports an inline
  error; no false saved state. Storage events refresh the agenda in other tabs.
  Calendar data is browser-local and account-keyed, not server-synchronized.
- Delete is reversible through an inline Undo action until another deletion or
  unmount; it restores the saved record. Completion has a checkbox-style button.
- Date ownership: existing react-day-picker for month navigation (localized and
  keyboard accessible), native date/time editor inputs with platform popup behavior
  accepted. Calendar arithmetic uses browser-local dates, not UTC date slicing.
- Scrollbar and theme ownership remain app/globals.css and its window adapters.
  app/workspace-calendar.css supplies only calendar geometry and token-based styles.

## Private focus

User-requested Work offline preference is account-backed and immediate, owned by
useFocusPreferencesStore and exposed on /settings. ActiveSessions is hidden and
unmounted; HomeWorkspace removes the rail. useSocket removes the current socket's
public session through the existing disconnect lifecycle, then reconnects for chat
without publishing timer events. Pending timer events are discarded when enabling
privacy. Turning it off syncs the current active/paused snapshot. Timer persistence,
completion and statistics continue through existing account services; this is not
network-offline support. Other browsers/devices restore the account preference on sign-in or window focus. Guests retain browser-local preferences.

Minimal timer route behavior: / and /es own the movable window. Other routes use
the persistent corner timer for active/paused sessions when there is no normal full
timer display, including in minimal mode. Route changes do not change the saved
mode or the movable window's visibility; manually hidden windows remain hidden
when returning home.

## Workspace settings audit

Explicit user scope: only Minimal timer, Work offline and Hide room selector.
UserSettings + /api/settings/workspace own persistent values; SettingsChange stores
actual committed before/after boolean changes with user and timestamp, atomically
under an account-row lock. Identical retries are no-ops and do not duplicate logs.
AdminSettingsChanges and the authorizeAdmin-protected API expose newest-first
50-row URL pagination, loading/error/retry/empty states and Kyiv timestamps.
Failed client saves preserve the choice and offer Retry; account transitions discard
old-account pending changes and ignore late responses. Guests remain local without
fabricated audit records. Closing/reopening the mini window is not a preference edit.


## Administration conversions

Source: the user's November 16 clarification; `app/api/admin/conversions/route.ts`,
`lib/conversionPeriod.ts` and `AdminConversions`. The read-only endpoint authorizes
with authorizeAdmin, disables caching and aggregates existing GuestVisit and User
records only. No new events, schema columns or migrations are needed for this step.

For an inclusive Kyiv creation-date range, total visitors = unconverted visits + current
anonymous profiles + current registered profiles. Anonymous users includes only profiles that are still anonymous; its rate is
current anonymous / all visitors. Registered users are counted separately;
registration rate is registered / all visitors, including guests without a profile. Conversion preserves the existing
anonymous User.createdAt; transition dates are intentionally irrelevant. Deleted
records are excluded, and these are current-state counts, not event history.

The main activity rate is accounts with lastSeenAt >= createdAt + 24 elapsed hours,
divided by all visitors in the group. Continuous presence and actual return both
qualify. GuestVisit has no lastSeenAt and contributes only to the denominator.
Activity may occur after the selected range; accounts younger than 24 hours remain
in the denominator and are separately noted. Zero denominators show a dash.

Default range is the seven full calendar days ending yesterday in Europe/Kyiv.
Native date inputs accept platform-owned popup geometry/locale/keyboard behavior,
as in the existing admin month picker. The server independently resolves local
midnights for DST and rejects invalid/reversed/future ranges. conversionStart,
conversionEnd and conversionReferrer persist in the URL; resetting dates preserves
source. The native referrer select reuses the New visitors filter convention.
Specific source and Direct/unknown filters always apply to GuestVisit; for User
they apply only to createdAt on/after 2026-11-15 00:00 Kyiv. Earlier profiles are
included regardless of referrer. All referrers imposes no source restriction.

useAdminData owns timeout, cancellation, loading/error states and Refresh retry.
The activity card is primary; count/rate cards stack on mobile without introducing
page-height bounds. Verification leaves runtime rendering to the user; no project
launch, build or tsc.


The same Conversions section includes a combined table of GuestVisit, anonymous
User and registered User records. A single shared SQL dataset applies the date
range and November 15 referrer exception to both metrics and rows. Counts and
paged rows use one Repeatable Read snapshot. The server returns 50 records per
page, clamps out-of-range pages and sorts by createdAt descending, then kind and
ID for stable ties. conversionPage persists in the URL; changes to dates/source
reset it. Pagination pins the displayed default date range when sharing links.
Rows show user/profile or visitor IP/ID, type, creation and last-seen Kyiv times,
24-hour activity, referrer and landing page. Guest last-seen/activity and account
landing pages are unavailable rather than fabricated. Existing native admin table,
scroll region, pagination, useAdminData and profile-link owners are reused.


## Timer sound preferences

UserSettings.startSound/stopSound and /api/settings own saved sound IDs;
lib/timerSounds.ts owns their allowlist and English/Spanish option names.
/settings edits these with the existing explicit Save action. Separate native
selects accept platform popup behavior; Preview plays the draft choice at the
current volume and reports playback failure inline without losing the selection.
Ten local CC0 recordings offer 3.84–12.79-second bell/chime/gong cues at the end
of the list, after the five original options. Labels display only the localized
name, without duration; public/sounds/CREDITS.md records provenance. The shared
notificationSound engine replaces playback for previews/stops and queues timer
starts behind the completion sound, preserving its full tail without delaying
the actual timer. A new preview or stop also cancels queued starts.
The timer plays Start on actual session starts and Stop on manual stop or interval
completion, respecting the existing sound toggle and volume. Pause/resume stay
quiet. Missing legacy values fall back to Classic. The additive migration defaults
existing accounts to Classic; new sound IDs are validated server-side.

## Group sessions

A session has a fixed start and one plan (focus rounds and breaks). The current phase is
derived from the plan and the clock (`lib/groups/schedule.ts`), on the server and in every
browser alike, so nothing advances the timer and nobody can pause it.

- Pomo hosts a session every 3 hours, counted in UTC. Rows are created when someone looks.
  Its address is known in advance: `/sessions/pomo-YYYYMMDDHH` in UTC, up to 30 days ahead.
  `/sessions/next` always redirects to the next session and keeps the query string.
- Accounts plan their own sessions, up to 14 days ahead and 5 at a time, public or in a room
  they belong to. Room sessions are visible to people who can open the room.
- Guests can join. Their IDs never leave the server.
- One check-in covers the whole session. It opens 5 minutes before the start and closes 10 minutes
  after it. Without it a member is out and cannot return. Nobody confirms anything in breaks.
  Latecomers can enter a later round from its break until 5 minutes after it starts (half a round
  at most).
- Closing the tab does not end the membership: the rounds are still saved, like a personal timer
  that keeps running. Once the session has started, members with an account who are not online in
  Pomo are left out of the counts, faces and list. Guests are always shown, because their presence
  is unknown, and so is everyone while the socket is disconnected.
- Leaving before the start removes the sign-up. Leaving later is final and asks first.
- The group goal is the host's number of hours or, without one, all the time the members
  signed up for. Someone leaving does not lower it. It is shown on the session's page only.
- One person is in one place: overlapping sessions are refused, checking in stops and saves
  a personal timer, and starting a personal timer leaves a running group. Focus Friends and
  a running group exclude each other.
- The home page keeps group sessions in the drawer and does not advertise them. The one exception
  is a due check-in, which stands above the timer because a member who misses it loses the place. Other
  pages show a reminder while a check-in is due.
- Joining or creating on the home page opens the session's room in place of the personal timer,
  unless a personal timer is running. The room is the person's own timer without start, pause
  or modes: a countdown to the start, the clock and the task picker, whose choice the others see. It survives a reload of the tab.
- "Leave the room" closes the room before the check-in, keeps the place and says so; the ticket's
  "Go to the room" opens it again. "Cancel my place" beside the people gives it up. After the
  check-in the way out is "Leave the session", which asks first once the session runs.
- While the room is open its people replace the active sessions, also during private focus.
- Group time is saved with the task's title, but is not linked to the task or its project.
- The holiday offer never opens on session pages or over the shared timer.
- After a session the room shows the group's and the person's time, how often they have met the
  companion they know best, and a button for the next session. Sessions whose door is already
  open are not offered there.
- `/statistics` has a free Together panel (`/api/group-sessions/history`). Companions are people who
  focused at the same time for at least a minute. Guests are counted without a name; people blocked
  in either direction are left out. Group days and other days are compared only from 5 finished
  days of each, and as two averages, never as an effect of the group.
- The admin section Group sessions lists every session someone checked in to, with its people,
  check-in and leaving times and focus. It reads the same tables, so deleting an account or room
  removes its entries.
- The socket only sends `groups-changed` without data; pages then read `/api/group-sessions`.

## Focus together drawer

The home page has one drawer for Focus Friends and group sessions (`components/together`).

- Hovering a tab for 130ms shows its panel; leaving closes it after 400ms. This never moves focus.
- Clicking a tab, or pressing or focusing anything in the panel, pins it. A pinned panel ignores
  hovering and closes with the X, Escape, its own tab or a press outside. Dialogs do not count as
  outside. Touch and keyboard always pin.
- Escape and the X return focus to the tab when it was inside the panel.
- `pomo:open-friends`, `?friends=open` and "View invitation" open Friends pinned. An incoming
  invitation still shows its message, and a starting shared session closes the panel.
- Groups shows one thing first: the person's own session or, without one, a sentence on what this is
  and the next session as a card. Up to three more follow under Later. Sessions that overlap with
  the person's own are not offered, because joining them would be refused.
- The join button says what happens: "Join now" starts at once, "Join at 3:30 PM" waits for the next
  round, "Count me in" keeps a place. A ticket says when Pomo will ask for "I'm here". Interface text
  never says "check in".
- Entering a room from the panel closes it.
- Creating works like inviting a friend: start, focus, number of breaks and break length, all preset,
  with a live total. The name is optional. In the drawer the form takes the place of the list, and
  the new session's room opens; elsewhere it is a dialog and the session's page opens.
- The steppers stop at the server's limits. A start time that has already passed today moves to
  tomorrow when the field is left.
- Visitors see why Friends needs an account; creating a session opens registration.
- Private focus hides the green dot. What the person signed up for always shows.
- The admin metric for Focus Friends counts a pinned panel, never hovering.
- The holiday offer waits while the drawer is open.

## 2026, sliced

The only annual recap; it replaced the starry 2026 Wrapped on 2026-12-31. Signed-in accounts open
it from /statistics and /journal/monthly without a plan check. YearSliceProvider also checks for
activity from December 31, 2026 through January 15, 2027 in the browser calendar and then shows
YearSliceInvite in the middle of the window. It waits for a visible tab and closed modals, has no
timer and ignores clicks outside. It ends only when the person closes it (button, X or Escape) or
opens the year; until then it returns after a reload. The decision is kept per account and
browser in localStorage.

GET /api/wrapped/2026/slice uses the authenticated account and the validated browser timezone.
With `check` it only returns availability. Sessions count by original local start, with the same
minutes as Statistics. Seeds carry day, start, minutes, planned minutes, whether the timer was
stopped, a company group and a project index. Project names are sent only to their owner; task
names and identifiers are never sent.

- Total time shows whole hours and the average per active day.
- The year chart has one bar per seven days from January 1; the last bar also holds December 31.
  The best month is the one with the most focus time.
- The longest session is a single session. When several share the length, the first is named.
- Projects rank by focus time, as in the time report: five by name, the rest together. Time without
  a project is stated separately. Without any project the chapter is left out.

Company means another timer ran for at least half of the session. Only accepted friends are
named, at most four, only for time after the friendship began and never when either side
blocked the other. Everyone else is one unnamed group. If presence cannot be read, the
company chapter is left out and the rest still opens. The stopwatch has no planned end, so it
is excluded from finished and stopped timers. A tricky minute is named only when at least six
stops, and a quarter of all stops, fall within one minute of it.

Drag the timer to January or press the button to begin. Arrow keys, swipes, chapter buttons
and Back/Next move between chapters. Pointing at or tapping a seed shows its session.
Loading has a 20 second limit; failures offer a retry and an empty year has its own message.
