# Daymark

Habits and to-do lists on one page, sorted into morning, afternoon and evening.

https://harsh.bet/daymark/

## What it does

- Today puts habits and tasks together under Morning, Afternoon and Evening, with everything else below.
- Lists hold tasks with a time of day, a start time, a due date, a priority and notes. A list can start over every day.
- Paste a whole list and its headings turn into times of day or new lists.
- Any task can have a timer, with breaks.
- Habits can be done / not done, a count, a time, a distance or any amount with a unit.
- Goals are "reach at least" or "stay at or below", with daily, selected-day, interval, weekly and monthly schedules.
- Week, Month and Year pages, plus a history page for each habit with streaks, a year of days and notes.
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
| `src/metrics.ts` | Goals, streaks, strength and day scores |
| `src/store.ts` | IndexedDB and localStorage for habits |
| `src/backup.ts` | One backup file for habits and lists |
| `src/useDaymarkSync.ts`, `src/sync-core.ts` | Owner sync through Firestore |
| `src/habitTemplates.ts` | The ideas for a first habit |
| `src/lists/` | Everything about lists: saving, sync, pasting, dragging, the timer |
| `src/lists/today.ts` | Which tasks show up on Today, and where |
| `public/documentation/` | The help page |
| `integrations/gmail-inbox-sync/` | A Google Apps Script that turns emails from one sender into Inbox tasks |

Habits sync to Firestore under `daymark_users/{vaultId}`, with one document per habit and per entry. A reset or restore gets a new generation id, so a device that was offline can't bring deleted habits back without asking.

Lists sync under `slate_users/{vaultId}`, with one document per list and per task. The newest edit wins, and a deleted task stays behind as a marker so it can't come back from another device. They came from Slate, a to-do app that is now part of Daymark, and they keep its storage names (`slate-todo-state-v1` in the browser) so that lists made there open here as they are. `src/lists/planner.ts` copies unfinished goals from Planner, which Daymark also replaced.

The Today page at harsh.bet/today reads the same saved habits and lists, so a change to how they are saved needs one in the `harsh4873.github.io` repository too. `tests/fixtures/saved-lists.json` is the copy both sides test against.

`firestore.rules` is shared by several apps in the same Firebase project. Deploying it replaces the rules for all of them, so keep it identical across those repositories.

## Deploy

A push to `main` runs the checks and publishes the built site to GitHub Pages. It does not deploy the Firestore rules.
