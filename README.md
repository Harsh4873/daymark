# Daymark

Habits and to-do lists on one page, sorted into morning, afternoon and evening.

https://harsh.bet/daymark/

## What it does

- Today puts habits and tasks together under Morning, Afternoon and Evening, with everything else below, plus **All** / **Left** / **Due** filters and one-tap **Copy summary** as plain text.
- A daily goal, a day streak with shields, points, combos and levels, a reward and a forfeit, and a Next up card. These came from Slate.
- Over 50 habit icons. A new habit gets an icon and a color from its name.
- Tasks that are really a daily routine, such as lists named for a time of day, can be turned into habits. The tasks are archived, not deleted.
- Lists hold tasks with a time of day, a start time, a due date, a priority and notes, with due/priority filters and non-destructive sorting. A list can start over every day.
- Paste a whole list and its headings turn into times of day or new lists.
- Any task can have a timer, with breaks.
- Habits can be done / not done, a count, a time, a distance or any amount with a unit.
- Goals are "reach at least" or "stay at or below", with daily, selected-day, interval, weekly and monthly schedules.
- Week, Month and Year pages, plus a history page for each habit with streaks, a 30-day trend, a year of days, notes and one-click duplication for changing locked goals.
- Keyboard shortcuts for navigation, stepping periods, adding items and searching (`?` opens the list).
- Works offline and installs as an app.
- Everything is saved in the browser, with a backup file and a CSV export of habit entries. Sync is only set up for the site owner.

## Run it

```sh
npm ci
npm run dev
```

Checks before publishing:

```sh
npm test
npm run typecheck
npm run build
```

## Where things are

| Path | What it holds |
| --- | --- |
| `src/model.ts` | Habit and entry types |
| `src/metrics.ts` | Goals, streaks, strength, 30-day trends and day scores |
| `src/summary.ts` | Plain-text daily summary builder |
| `src/points.ts` | Daily goal, streak, shields, points and levels, worked out from check-ins |
| `src/icons.tsx`, `src/habitLook.ts` | Habit icons, and the icon and color a name suggests |
| `src/routine.ts` | Finding routine tasks and turning them into habits |
| `src/store.ts` | IndexedDB and localStorage for habits |
| `src/backup.ts` | One backup file for habits and lists |
| `src/useDaymarkSync.ts`, `src/sync-core.ts` | Owner sync through Firestore |
| `src/habitTemplates.ts` | The ideas for a first habit |
| `src/lists/` | Everything about lists: saving, sync, pasting, dragging, the timer |
| `src/lists/today.ts` | Which tasks show up on Today, and where |
| `public/documentation/` | The help page |
| `integrations/gmail-inbox-sync/` | A Google Apps Script that turns emails from one sender into Inbox tasks |

Habits sync to Firestore under `daymark_users/{vaultId}`, with one document per habit and per entry. A habit with one of the newer icons keeps one of the first fourteen in `icon` and the newer one in `glyph`, because older copies refuse a habit whose `icon` they don't know. Points settings sync in the profile. A reset or restore gets a new generation id, so a device that was offline can't bring deleted habits back without asking.

Lists sync under `slate_users/{vaultId}`, with one document per list and per task. The newest edit wins, and a deleted task stays behind as a marker so it can't come back from another device. They came from Slate, a to-do app that is now part of Daymark, and they keep its storage names (`slate-todo-state-v1` in the browser) so that lists made there open here as they are. `src/lists/planner.ts` copies unfinished goals from Planner, which Daymark also replaced.

The Today page at harsh.bet/today reads the same saved habits and lists, so a change to how they are saved needs one in the `harsh4873.github.io` repository too. `tests/fixtures/saved-lists.json` is the copy both sides test against.

`firestore.rules` is shared by several apps in the same Firebase project. Deploying it replaces the rules for all of them, so keep it identical across those repositories.

## Deploy

A push to `main` runs the checks and publishes the built site to GitHub Pages. It does not deploy the Firestore rules.
