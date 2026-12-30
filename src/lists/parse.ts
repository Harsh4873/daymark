import { isDateKey, isTimestamp } from '../dates';
import {
  DEFAULT_LIST_COLOR,
  isDaypart,
  isHexColor,
  isListKind,
  isPriority,
  type ListsSettings,
  type ListsState,
  type Task,
  type TaskList,
} from './model';
import { sortByOrder } from './order';
import { isValidDurationMin, isValidStartMin } from './task-time';

/** Ids are also cloud document ids, so they have to be valid ones. */
function isValidId(value: unknown): value is string {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= 200
    && value !== '.'
    && value !== '..'
    && !value.includes('/')
    && !/^__.*__$/.test(value);
}

/** Points came from Slate's streak game. Daymark keeps them in the data and doesn't show them. */
function isValidPoints(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 500;
}

function parseList(value: unknown): TaskList | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (!isValidId(raw.id) || typeof raw.title !== 'string') return null;
  if (!isTimestamp(raw.createdAt) || !isTimestamp(raw.updatedAt)) return null;
  if (typeof raw.order !== 'number' || !Number.isFinite(raw.order)) return null;
  return {
    id: raw.id,
    title: raw.title,
    color: isHexColor(raw.color) ? raw.color : DEFAULT_LIST_COLOR,
    order: raw.order,
    collapsed: raw.collapsed === true,
    ...(isListKind(raw.kind) ? { kind: raw.kind } : {}),
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    ...(raw.deleted === true ? { deleted: true } : {}),
    ...(isTimestamp(raw.archivedAt) ? { archivedAt: raw.archivedAt } : {}),
  };
}

function parseTask(value: unknown): Task | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (!isValidId(raw.id) || typeof raw.title !== 'string') return null;
  // The list may not have arrived from the cloud yet, so an unknown list id is fine.
  if (typeof raw.sectionId !== 'string' || !raw.sectionId) return null;
  if (!isTimestamp(raw.createdAt) || !isTimestamp(raw.updatedAt)) return null;
  if (typeof raw.order !== 'number' || !Number.isFinite(raw.order)) return null;
  const timers = raw.pomodoroCompleted;
  // The oldest copies didn't record when a task was checked. Its last edit is the closest there is.
  const completedAt = isTimestamp(raw.completedAt) ? raw.completedAt : raw.done === true ? raw.updatedAt : undefined;
  return {
    id: raw.id,
    sectionId: raw.sectionId,
    title: raw.title,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    done: raw.done === true,
    ...(completedAt ? { completedAt } : {}),
    ...(isDateKey(raw.due) ? { due: raw.due } : {}),
    ...(isPriority(raw.priority) ? { priority: raw.priority } : {}),
    ...(typeof timers === 'number' && Number.isInteger(timers) && timers > 0 ? { pomodoroCompleted: timers } : {}),
    ...(isDaypart(raw.daypart) ? { daypart: raw.daypart } : {}),
    ...(isValidStartMin(raw.startMin) ? { startMin: raw.startMin } : {}),
    ...(isValidDurationMin(raw.durationMin) ? { durationMin: raw.durationMin } : {}),
    ...(isHexColor(raw.color) ? { color: raw.color } : {}),
    ...(isValidPoints(raw.points) ? { points: raw.points } : {}),
    order: raw.order,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    ...(raw.deleted === true ? { deleted: true } : {}),
    ...(isTimestamp(raw.archivedAt) ? { archivedAt: raw.archivedAt } : {}),
  };
}

function parseAll<T extends { id: string }>(
  items: unknown[],
  parse: (item: unknown) => T | null,
  label: string,
  skipUnreadable: boolean,
): T[] {
  const found = new Map<string, T>();
  for (const item of items) {
    const parsed = parse(item);
    if (parsed && !found.has(parsed.id)) found.set(parsed.id, parsed);
    else if (!skipUnreadable) {
      throw new Error(parsed
        ? `The saved lists contain the same ${label} twice.`
        : `The saved lists contain a ${label} that can’t be read.`);
    }
  }
  return [...found.values()];
}

/** `skipUnreadable` is for cloud copies, where one bad document shouldn't hold back the rest. */
export function parseListsState(value: unknown, { skipUnreadable = false } = {}): ListsState {
  if (!value || typeof value !== 'object') throw new Error('The saved lists can’t be read.');
  const raw = value as Record<string, unknown>;
  if (raw.version !== 1) throw new Error('These lists were saved by a version this app doesn’t know.');
  if (!Array.isArray(raw.sections) || !Array.isArray(raw.tasks)) {
    throw new Error('The saved lists are missing their lists or tasks.');
  }
  const savedSettings = (raw.settings ?? {}) as Record<string, unknown>;
  const { theme } = savedSettings;
  const settings: ListsSettings = {
    theme: theme === 'dark' || theme === 'light' ? theme : 'system',
    hideCompleted: savedSettings.hideCompleted === true,
    updatedAt: isTimestamp(savedSettings.updatedAt) ? savedSettings.updatedAt : new Date(0).toISOString(),
  };
  return {
    version: 1,
    settings,
    sections: sortByOrder(parseAll(raw.sections, parseList, 'list', skipUnreadable)),
    tasks: sortByOrder(parseAll(raw.tasks, parseTask, 'task', skipUnreadable)),
  };
}
