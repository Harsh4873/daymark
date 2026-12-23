# Daymark

A habit tracker for daily, weekly and monthly goals.

https://harsh.bet/daymark/

## What it does

- Habits can be done / not done, a count, a time, a distance or any amount with a unit.
- Goals are "reach at least" or "stay at or below", with daily, selected-day, interval, weekly and monthly schedules.
- Today, Week, Month and Year pages, plus a history page for each habit with streaks, a year of days and notes.
- Works offline and installs as an app.
- Everything is saved in the browser, with a backup file and a CSV export. Sync is only set up for the site owner.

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
| `src/store.ts` | IndexedDB and localStorage, backup checks |
| `src/useDaymarkSync.ts`, `src/sync-core.ts` | Owner sync through Firestore |
| `src/habitTemplates.ts` | The ideas on the first screen |
| `public/documentation/` | The help page |

Owner data is stored in Firestore under `daymark_users/{vaultId}`, with one document per habit and per entry. A reset or restore gets a new generation id, so a device that was offline can't bring deleted habits back without asking.

`firestore.rules` is shared by several apps in the same Firebase project. Deploying it replaces the rules for all of them, so keep it identical across those repositories.

## Deploy

A push to `main` runs the checks and publishes the built site to GitHub Pages. It does not deploy the Firestore rules.
