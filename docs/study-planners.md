# Study planners and templates

Implemented on 2026-10-22 in the existing English SEO tools shell.

| Route | Purpose |
| --- | --- |
| `/weekly-study-planner` | Balance topics and estimated sessions across selected study days; school-week, reading/writing and custom templates |
| `/exam-revision-planner` | Plan topic revision, practice and mistake review through an inclusive last revision day |
| `/pomodoro-calculator` | Calculate complete focus sessions and intervening breaks inside one time budget |

The first version calculates schedules locally. It does not require an AI service,
API key, new dependency, database change, or account. Topic choice and effort
estimates belong to the user. No syllabus generation, mastery assessment, or
spaced-repetition algorithm is implied.

## Scheduling contract

- Start and end dates are inclusive, spanning at most 90 civil days. Native date
  inputs accept OS calendar behavior. Initial dates use the browser's local day;
  subsequent calendar arithmetic uses UTC date-only values to avoid DST drift.
- The exam field is **Last revision day**, normally the day before the exam. It is
  included in the plan; the app does not reinterpret it as the exam date.
- Choose available weekdays and one budget of 15–480 whole minutes for each selected
  day. Focus sessions are 5–90 minutes; breaks are 0–30 minutes.
- There are 1–12 named topics, each needing 1–100 whole sessions. Longer names are
  limited to 120 characters. These are workload estimates, not curriculum advice.
- Daily capacity is `floor((budget + break) / (focus + break))`. Only complete
  sessions count; no break follows the last session of a day. Long breaks are not
  inserted automatically. Meals and other commitments are outside the budget.
- Scheduled work is spread across selected dates. Topics rotate round-robin while
  they have remaining sessions. This does not enforce task prerequisites; users
  should check dates for work that must happen in a particular sequence.
- Demand beyond available capacity stays explicitly unscheduled, with counts by
  topic. Days are never silently extended and daily budgets are never exceeded.
- The calculator derives its session count from capacity in one time budget.
  When zero sessions fit, the output explains how to change the timing and
  still permits export.

## UI and persistence

`StudyPlanner` owns the weekly and exam revision modes. Form edits preserve the
last generated result, which is labelled as the previous version until the user rebuilds it.
Rebuilding clears checkmarks; Undo restores the previous snapshot. Replacing a
template or removing a topic also offers Undo. Labels say Prepare next session
then Start focus: opening the timer does not start it automatically.

`PomodoroCalculator` shows a live plan as soon as the page opens. Quick time choices,
25/5, 50/10 and custom intervals configure the plan. Start focus begins the next
timer directly. Completing a focus interval checks it off and offers a break
between sessions. Plan details contains a task name, manual checkmarks, individual
starts, CSV and print. Restore previous timing recovers earlier checkmarks until
the user applies the new timing or starts the new round.

`useLocalStudyTimer` owns countdown timing, pause/resume/reset, visibility updates
and cleanup. Finishing a focus countdown checks off its session once. A break is
prepared and started manually; the last session has no planned trailing break.
Closing the timer unlocks planning inputs. Timer intervals are not account focus
sessions, do not alter the main timer, and do not award statistics or achievements.
Leaving or reloading resets the clock.

Drafts, generated input and checkmarks save to `pomo:planner:v1:<mode>` in browser
localStorage, when available. The app has one current plan per mode, not a cloud
archive. Drafts survive incomplete numeric edits and are validated on generation.
Restoration validates shapes, bounds, generated input and completion IDs. Unknown
or malformed snapshots fall back to a fresh template with a visible notice.

Storage failures keep current work in memory and expose retry. Other-tab updates
pause saving until the user chooses which version to retain. Leaving with an
active local timer or unresolved persistence uses the existing unsaved-change
dialog (English planner variant); browser unload uses its native lifecycle guard.
No new global toast, modal, scrollbar, or session-service owner is introduced.

CSV contains every scheduled row, intervening breaks, completion and unscheduled
topic summaries. Topic cells are quoted and protected against spreadsheet formulas.
Printing reveals all schedule days, including those outside the current seven-day
view, and hides editing controls, navigation, and the temporary clock. A printed
or exported plan is a snapshot; it does not update with later edits.

## SEO integration

`lib/plannerPages.ts` owns the distinct metadata and server-rendered practical
content, visible FAQs and template examples. `PlannerLandingPage` renders canonical,
Open Graph, WebPage/WebApplication/BreadcrumbList and matching FAQ schema. The
separate planner registry feeds the sitemap, homepage planner links and route
classification. The existing tools header/footer links to the weekly planner;
the three planners link to each other and relevant timers. Robots policy is unchanged.

## Manual acceptance

No application, tests, build or tsc is run for this task. These are user-owned checks:

1. Open all three routes, including with JavaScript disabled; inspect metadata,
   sitemap, editorial text, FAQ/schema agreement and navigation links.
2. Weekly: generate the example, edit a topic, confirm stale-result guidance,
   rebuild, check a session, switch templates and Undo. Refresh and confirm draft,
   generated plan and completion restore without restoring the active clock.
3. Invalid form cases: blank values, invalid/reversed dates, >90 days, no weekdays,
   no selected weekday in the range, blank names, fractional/negative/oversized
   durations and counts. Expect associated errors and first-invalid-field focus.
4. Calculator: change a preset and verify that the plan updates immediately. 120/25/5 = 4 sessions, 100 focus minutes, 15 break minutes and 5 spare;
   60/25/5 = 2 sessions and 5 spare; 120/50/10 = 2 sessions and 10 spare;
   15/25/5 = zero sessions and an actionable notice. Break zero still works. Start
   focus in one click, pause and resume, then finish or skip a break. Change the
   timing after a completed session and restore it to recover the checkmark.
5. Overload: one selected day with budget60/focus25/break5 and demand5 schedules
   two sessions and leaves three unscheduled. Export must include those three.
6. Select dates across a DST boundary; count selected dates and inspect calendar
   captions. Exam output includes exactly the displayed last revision day.
7. Prepare/start/pause/resume/reset a session. Completion checks it off once;
   prepare/start the break. Leaving warns and resets only this local clock.
8. Test blocked/full storage, retry, malformed saved JSON, and two tabs editing the
   same mode. One tab must not silently overwrite the other's save. Numeric input
   such as `1e2` must survive local restore when supported by the browser.
9. Download a full and overloaded plan; inspect break-after zero on each day's last
   session and spreadsheet safety with a topic starting `=`, `+`, `-`, or `@`.
10. Print a plan longer than seven selected days: every day should appear, without
    navigation, controls, scenery, fixed widgets or timer. Check light/dark themes,
    keyboard operation, native date picker, narrow/short screens and reduced motion.

## Exam Study Planner quick entry

`/exam-study-planner` adds a distinct three-field flow: exam name, actual exam date,
and available hours **per day**, including short breaks. It includes every day
from browser-local today to the day before the exam, with a 1–90-day horizon and
0.5–8 daily hours expressed in whole minutes. Shared calendar and Pomodoro helpers
keep arithmetic consistent with the other planners. The fixed 25/5 schedule shows
compact numbered Pomodoro blocks with no invented tasks or preparation phases.
The user chooses what to study. Breaks are described once per day when there is
more than one block, and the text download follows the same structure.
There is no trailing break or automatic long break. Results show seven days at a
time; the text download includes all days. No account is required.
The registry automatically includes the route in sitemap, homepage and related
planner links. Server content, metadata and FAQ JSON-LD use the same page record.

Manual checks: tomorrow / today / past / 90 / 91-day deadlines; empty fields;
0.5, 1, 1.5, 2 and 8-hour budgets; narrow layout and dark theme; keyboard error
focus and result focus; edited-input notice; final partial page; full text download;
exam-name markup remains plain text; date ranges across daylight saving changes.
Build, project launch and tsc are intentionally not run per user instructions.

The quick planner now reuses `PlannerSessionTimer` with the other planners. Select
a Pomodoro or Prepare next Pomodoro, then Start focus. Pause/resume/reset and manual
five-minute breaks are available inline; the final daily session has no break.
Completion is marked once and persists locally until rebuilding. While the timer
is open, editing, other sessions, and pagination are locked. Closing restores
focus; navigation uses the shared leave guard when local saving fails. Manually check these interactions
and the absence of a container outline when clicking the exam heading.

### Quick planner persistence

`lib/examPlannerStorage.ts` owns versioned validation for the quick planner's
`pomo:exam-study-planner:v1` snapshot: draft fields, original generated dates,
plan metrics, pagination, completion IDs, selection, and timer phase/state.
Restoration never regenerates an existing plan from today's date. The shared
local timer accepts an optional validated snapshot; other consumers keep their
existing behavior. Running timers restore from an absolute deadline, while paused
and idle timers retain remaining milliseconds. Elapsed focus intervals finish once
on return; breaks still require explicit preparation and start. Timer snapshots
save on state transitions rather than on every countdown tick.
Storage is browser-local, without account or cross-device sync. Saving begins only
after restoration. Malformed data and storage failures keep the current view usable
with explicit recovery; other-tab updates block writes until the user chooses a
version. Download remains available as a separate plain-text copy of the schedule.

Manual checks: reload incomplete drafts, stale-result edits, later schedule pages,
completed blocks, running/paused/reset/finished focus and break intervals. Return
after a focus deadline and confirm exactly one Done mark with no auto-started
break. Check malformed JSON, invalid dates/IDs/durations, blocked storage, and
conflicting edits in two tabs. Project launch, builds, and tsc remain unrun.
