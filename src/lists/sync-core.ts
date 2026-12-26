import { isTimestamp } from '../dates';
import { omitUndefinedDeep, stableStringify } from '../sync-core';
import type { ListsSettings, ListsState, Task, TaskList } from './model';

/**
 * How lists sync: every list and every task is its own cloud document, and the
 * newest edit of each one wins. A deleted item is kept with `deleted: true`, so
 * other devices drop it too instead of bringing it back.
 */
export interface CloudListsRoot {
  schemaVersion: 1;
  settings: ListsSettings;
  updatedAt: string;
}

interface Stamped {
  updatedAt: string;
}

function timeOf(value: string) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * The stamp for a local edit. It always comes after every edit this device has
 * seen, so another device with a fast clock can't hold on to an older copy.
 */
export function timestampAfterState(state: ListsState, deviceNow = Date.now()): string {
  let latest = timeOf(state.settings.updatedAt);
  for (const list of state.sections) latest = Math.max(latest, timeOf(list.updatedAt));
  for (const task of state.tasks) latest = Math.max(latest, timeOf(task.updatedAt));
  return new Date(Math.max(deviceNow, latest + 1)).toISOString();
}

/** Equal stamps fall back to comparing contents, so two devices always pick the same copy. */
export function selectNewer<T extends Stamped>(left: T, right: T): T {
  const leftTime = timeOf(left.updatedAt);
  const rightTime = timeOf(right.updatedAt);
  if (leftTime !== rightTime) return leftTime > rightTime ? left : right;
  return stableStringify(left) >= stableStringify(right) ? left : right;
}

function mergeById<T extends Stamped & { id: string }>(local: T[], remote: T[]): T[] {
  const merged = new Map(local.map((item) => [item.id, item]));
  for (const item of remote) {
    const existing = merged.get(item.id);
    merged.set(item.id, existing ? selectNewer(existing, item) : item);
  }
  return [...merged.values()];
}

export function mergeLists(local: ListsState, remote: ListsState): ListsState {
  return {
    version: 1,
    settings: selectNewer(local.settings, remote.settings),
    sections: mergeById(local.sections, remote.sections),
    tasks: mergeById(local.tasks, remote.tasks),
  };
}

export function sameLists(left: ListsState, right: ListsState) {
  return stableStringify(left) === stableStringify(right);
}

export function serializeRoot(settings: ListsSettings): CloudListsRoot {
  return omitUndefinedDeep({ schemaVersion: 1, settings, updatedAt: settings.updatedAt });
}

export function isCloudRoot(value: unknown): value is CloudListsRoot {
  if (!value || typeof value !== 'object') return false;
  const root = value as Partial<CloudListsRoot>;
  return root.schemaVersion === 1
    && isTimestamp(root.updatedAt)
    && Boolean(root.settings)
    && typeof root.settings === 'object';
}

/** The cloud documents in the saved shape, ready for `parseListsState` to check. */
export function assembleCloudLists(root: CloudListsRoot | null, sections: unknown[], tasks: unknown[]): unknown {
  return {
    version: 1,
    settings: root?.settings ?? { theme: 'system', hideCompleted: false, updatedAt: new Date(0).toISOString() },
    sections,
    tasks,
  };
}

export interface InitialListsSync {
  state: ListsState;
  uploadLists: TaskList[];
  uploadTasks: Task[];
  uploadRoot: boolean;
}

function missingOrOlder<T extends { id: string }>(merged: T[], cloud: T[]): T[] {
  const cloudById = new Map(cloud.map((item) => [item.id, item]));
  return merged.filter((item) => {
    const remote = cloudById.get(item.id);
    return !remote || stableStringify(item) !== stableStringify(remote);
  });
}

/** Right after sign-in: merge both copies, then upload only what the cloud doesn't have yet. */
export function resolveInitialLists(local: ListsState, cloud: ListsState | null): InitialListsSync {
  if (!cloud) {
    return { state: local, uploadLists: local.sections, uploadTasks: local.tasks, uploadRoot: true };
  }
  const state = mergeLists(local, cloud);
  return {
    state,
    uploadLists: missingOrOlder(state.sections, cloud.sections),
    uploadTasks: missingOrOlder(state.tasks, cloud.tasks),
    uploadRoot: stableStringify(state.settings) !== stableStringify(cloud.settings),
  };
}
