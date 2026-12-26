import type { ListsState } from './lists/model';
import { parseListsState } from './lists/parse';
import type { TrackerState } from './model';
import { parseTrackerState } from './store';

/**
 * One file holds everything. Habits stay at the top level, as they were before
 * Daymark had lists, so older backups and newer ones open the same way.
 */
export function buildBackup(tracker: TrackerState, lists: ListsState) {
  return JSON.stringify({ ...tracker, lists }, null, 2);
}

export interface Backup {
  /** Missing in a file that only has lists, and the other way around. */
  tracker?: TrackerState;
  lists?: ListsState;
}

export function readBackup(text: string): Backup {
  let saved: unknown;
  try {
    saved = JSON.parse(text);
  } catch {
    throw new Error('That file isn’t a Daymark backup.');
  }
  const raw = (saved ?? {}) as Record<string, unknown>;
  // A backup from Slate, which only had lists.
  if (Array.isArray(raw.sections) && Array.isArray(raw.tasks)) return { lists: parseListsState(raw) };
  return {
    tracker: parseTrackerState(raw),
    ...(raw.lists ? { lists: parseListsState(raw.lists) } : {}),
  };
}
