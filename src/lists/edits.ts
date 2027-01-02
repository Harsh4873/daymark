import { toDateKey } from '../dates';
import type { Daypart } from '../day-slots';
import {
  DEFAULT_LIST_COLOR,
  MAX_LIST_TITLE,
  MAX_TASK_NOTES,
  MAX_TASK_TITLE,
  isHexColor,
  makeId,
  type ListKind,
  type ListsSettings,
  type ListsState,
  type Task,
  type TaskList,
  type TaskPriority,
} from './model';
import { ORDER_GAP, lastOrder, needsRebalance, orderBetween, rebalanced, sortByOrder } from './order';
import { isTaskDone } from './today';

/**
 * Every change to the lists, as plain functions. Each takes the current lists
 * and a stamp, and returns new lists, or the same object when nothing changed.
 */

const ROUTINE_COLOR = '#5c8a6a';

export interface TaskFields {
  title: string;
  notes?: string;
  due?: string;
  priority?: TaskPriority;
  daypart?: Daypart;
  startMin?: number;
  durationMin?: number;
}

export type TaskPatch = Partial<TaskFields & { sectionId: string }>;
export type ListPatch = Partial<Pick<TaskList, 'title' | 'color' | 'collapsed'>> & { kind?: ListKind };

export interface NewTask extends TaskFields {
  done?: boolean;
  color?: string;
  points?: number;
}

export interface NewList {
  title: string;
  color?: string;
  kind?: ListKind;
  tasks: NewTask[];
}

function withoutBlanks<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;
}

function changeLists(state: ListsState, ids: Iterable<string>, now: string, change: (list: TaskList) => TaskList): ListsState {
  const targets = new Set(ids);
  let changed = false;
  const sections = state.sections.map((list) => {
    if (!targets.has(list.id)) return list;
    const next = change(list);
    if (next === list) return list;
    changed = true;
    return withoutBlanks({ ...next, updatedAt: now });
  });
  return changed ? { ...state, sections } : state;
}

function changeTasks(state: ListsState, ids: Iterable<string>, now: string, change: (task: Task) => Task): ListsState {
  const targets = new Set(ids);
  let changed = false;
  const tasks = state.tasks.map((task) => {
    if (!targets.has(task.id)) return task;
    const next = change(task);
    if (next === task) return task;
    changed = true;
    return withoutBlanks({ ...next, updatedAt: now });
  });
  return changed ? { ...state, tasks } : state;
}

function liveTasksIn(state: ListsState, listId: string) {
  return state.tasks.filter((task) => task.sectionId === listId && !task.deleted && !task.archivedAt);
}

function buildList(fields: ListFields & { id?: string }, order: number, now: string): TaskList {
  return withoutBlanks({
    id: fields.id ?? makeId('list'),
    title: fields.title.trim().slice(0, MAX_LIST_TITLE),
    color: isHexColor(fields.color) ? fields.color : fields.kind === 'routine' ? ROUTINE_COLOR : DEFAULT_LIST_COLOR,
    order,
    collapsed: false,
    kind: fields.kind,
    createdAt: now,
    updatedAt: now,
  });
}

function buildTask(fields: NewTask & { id?: string }, listId: string, order: number, now: string, checkedAt = now): Task {
  return withoutBlanks({
    id: fields.id ?? makeId('task'),
    sectionId: listId,
    title: fields.title.trim().slice(0, MAX_TASK_TITLE),
    notes: (fields.notes ?? '').slice(0, MAX_TASK_NOTES),
    done: fields.done === true,
    completedAt: fields.done ? checkedAt : undefined,
    due: fields.due,
    priority: fields.priority,
    daypart: fields.daypart,
    startMin: fields.startMin,
    durationMin: fields.durationMin,
    color: fields.color,
    points: fields.points,
    order,
    createdAt: now,
    updatedAt: now,
  });
}

// Lists

export interface ListFields {
  title: string;
  color?: string;
  kind?: ListKind;
}

export function addList(state: ListsState, now: string, fields: ListFields & { id: string }): ListsState {
  const title = fields.title.trim() || (fields.kind === 'routine' ? 'Daily routine' : 'New list');
  const order = lastOrder(state.sections.filter((list) => !list.deleted)) + ORDER_GAP;
  return { ...state, sections: [...state.sections, buildList({ ...fields, title }, order, now)] };
}

export function updateList(state: ListsState, now: string, listId: string, patch: ListPatch): ListsState {
  return changeLists(state, [listId], now, (list) => {
    if (list.deleted) return list;
    const title = patch.title === undefined ? list.title : patch.title.trim().slice(0, MAX_LIST_TITLE) || list.title;
    const next = { ...list, ...patch, title };
    const unchanged = (Object.keys(patch) as Array<keyof ListPatch>).every((key) => next[key] === list[key]);
    return unchanged ? list : next;
  });
}

export function moveList(state: ListsState, now: string, listId: string, direction: -1 | 1): ListsState {
  const lists = sortByOrder(state.sections.filter((list) => !list.deleted));
  const from = lists.findIndex((list) => list.id === listId);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= lists.length) return state;
  [lists[from], lists[to]] = [lists[to], lists[from]];
  const positions = rebalanced(lists);
  return changeLists(state, positions.keys(), now, (list) => {
    const order = positions.get(list.id) as number;
    return list.order === order ? list : { ...list, order };
  });
}

export function deleteList(state: ListsState, now: string, listId: string): ListsState {
  const next = changeLists(state, [listId], now, (list) => (list.deleted ? list : { ...list, deleted: true }));
  return next === state ? state : deleteTasks(next, now, liveTasksIn(state, listId).map((task) => task.id));
}

/** Undo for `deleteList`. `taskIds` are the tasks that were still in the list. */
export function restoreList(state: ListsState, now: string, listId: string, taskIds: string[]): ListsState {
  const next = changeLists(state, [listId], now, (list) => (list.deleted ? { ...list, deleted: undefined } : list));
  return restoreTasks(next, now, taskIds);
}

// Tasks

export function addTask(
  state: ListsState,
  now: string,
  listId: string,
  fields: TaskFields & { id: string },
  afterTaskId?: string,
): ListsState {
  if (!state.sections.some((list) => list.id === listId && !list.deleted)) return state;
  const siblings = sortByOrder(liveTasksIn(state, listId));
  const after = siblings.findIndex((task) => task.id === afterTaskId);
  const task = buildTask(fields, listId, lastOrder(siblings) + ORDER_GAP, now);
  const next = { ...state, tasks: [...state.tasks, task] };
  if (after < 0 || after === siblings.length - 1) return next;
  return moveTask(next, now, task.id, listId, siblings[after + 1].id);
}

export function updateTask(state: ListsState, now: string, taskId: string, patch: TaskPatch): ListsState {
  return changeTasks(state, [taskId], now, (task) => {
    if (task.deleted) return task;
    const sectionId = patch.sectionId !== undefined && state.sections.some((list) => list.id === patch.sectionId && !list.deleted)
      ? patch.sectionId
      : task.sectionId;
    const next: Task = {
      ...task,
      ...patch,
      sectionId,
      title: (patch.title ?? task.title).slice(0, MAX_TASK_TITLE),
      notes: (patch.notes ?? task.notes).slice(0, MAX_TASK_NOTES),
    };
    const unchanged = (Object.keys(patch) as Array<keyof TaskPatch>).every((key) => next[key] === task[key]);
    if (unchanged) return task;
    if (next.sectionId !== task.sectionId) {
      next.order = lastOrder(liveTasksIn(state, next.sectionId)) + ORDER_GAP;
    }
    return next;
  });
}

export function setTasksDone(
  state: ListsState,
  now: string,
  taskIds: Iterable<string>,
  done: boolean,
  checkedAt = now,
): ListsState {
  return changeTasks(state, taskIds, now, (task) => {
    if (task.deleted || (!done && !task.done)) return task;
    return { ...task, done, completedAt: done ? checkedAt : undefined };
  });
}

/** In a list that repeats daily, a check left over from an earlier day counts as unchecked. */
export function toggleTask(state: ListsState, now: string, taskId: string, date = new Date()): ListsState {
  const task = state.tasks.find((item) => item.id === taskId);
  if (!task) return state;
  const list = state.sections.find((item) => item.id === task.sectionId);
  return setTasksDone(state, now, [taskId], !isTaskDone(task, list, toDateKey(date)), date.toISOString());
}

/** Puts a task in a list, before another task or at the end. */
export function moveTask(
  state: ListsState,
  now: string,
  taskId: string,
  listId: string,
  beforeTaskId: string | null,
): ListsState {
  const moving = state.tasks.find((task) => task.id === taskId && !task.deleted);
  const targetExists = state.sections.some((list) => list.id === listId && !list.deleted);
  if (!moving || !targetExists || beforeTaskId === taskId) return state;

  const siblings = sortByOrder(liveTasksIn(state, listId).filter((task) => task.id !== taskId));
  const found = beforeTaskId ? siblings.findIndex((task) => task.id === beforeTaskId) : -1;
  const position = found < 0 ? siblings.length : found;
  const previousOrder = siblings[position - 1]?.order;
  const nextOrder = siblings[position]?.order;

  if (!needsRebalance(previousOrder, nextOrder)) {
    const order = orderBetween(previousOrder, nextOrder);
    return changeTasks(state, [taskId], now, (task) => (
      task.sectionId === listId && task.order === order ? task : { ...task, sectionId: listId, order }
    ));
  }

  siblings.splice(position, 0, moving);
  const positions = rebalanced(siblings);
  return changeTasks(state, positions.keys(), now, (task) => {
    const order = positions.get(task.id) as number;
    return task.sectionId === listId && task.order === order ? task : { ...task, sectionId: listId, order };
  });
}

export function deleteTasks(state: ListsState, now: string, taskIds: Iterable<string>): ListsState {
  return changeTasks(state, taskIds, now, (task) => (task.deleted ? task : { ...task, deleted: true }));
}

export function restoreTasks(state: ListsState, now: string, taskIds: Iterable<string>): ListsState {
  return changeTasks(state, taskIds, now, (task) => (task.deleted ? { ...task, deleted: undefined } : task));
}

export function countTimer(state: ListsState, now: string, taskId: string): ListsState {
  return changeTasks(state, [taskId], now, (task) => (
    task.deleted ? task : { ...task, pomodoroCompleted: (task.pomodoroCompleted ?? 0) + 1 }
  ));
}

// Everything at once

export function updateSettings(state: ListsState, now: string, patch: Partial<Pick<ListsSettings, 'hideCompleted'>>): ListsState {
  return { ...state, settings: { ...state.settings, ...patch, updatedAt: now } };
}

export interface ImportResult {
  state: ListsState;
  listIds: string[];
  taskIds: string[];
}

/**
 * Adds pasted lists. One that shares its name with an existing list adds to
 * that list instead of making a second one with the same name.
 */
export function importLists(
  state: ListsState,
  now: string,
  incoming: NewList[],
  { skipDuplicates = false, checkedAt = now }: { skipDuplicates?: boolean; checkedAt?: string } = {},
): ImportResult {
  const sections = [...state.sections];
  const tasks = [...state.tasks];
  const listIds: string[] = [];
  const taskIds: string[] = [];

  for (const entry of incoming) {
    const title = entry.title.trim().slice(0, MAX_LIST_TITLE);
    const wanted = entry.tasks.filter((task) => task.title.trim());
    if (!title || !wanted.length) continue;

    let target = sections.find((list) => !list.deleted && !list.archivedAt && list.title.trim().toLowerCase() === title.toLowerCase());
    if (!target) {
      target = buildList({ ...entry, title }, lastOrder(sections.filter((list) => !list.deleted)) + ORDER_GAP, now);
      sections.push(target);
      listIds.push(target.id);
    }

    const listId = target.id;
    const siblings = tasks.filter((task) => task.sectionId === listId && !task.deleted);
    const known = new Set(siblings.filter((task) => !task.archivedAt).map((task) => task.title.trim().toLowerCase()));
    let order = lastOrder(siblings);
    for (const fields of wanted) {
      order += ORDER_GAP;
      const task = buildTask(fields, listId, order, now, checkedAt);
      if (skipDuplicates && known.has(task.title.toLowerCase())) continue;
      known.add(task.title.toLowerCase());
      tasks.push(task);
      taskIds.push(task.id);
    }
  }

  if (!taskIds.length) return { state, listIds: [], taskIds };
  return { state: { ...state, sections, tasks }, listIds, taskIds };
}

/**
 * Puts tasks and lists away without deleting them. They keep their checks and
 * history and can be brought back with `restoreArchived`.
 */
export function archiveItems(state: ListsState, now: string, { listIds = [], taskIds = [] }: { listIds?: string[]; taskIds?: string[] }): ListsState {
  const withTasks = changeTasks(state, taskIds, now, (task) => (task.deleted || task.archivedAt ? task : { ...task, archivedAt: now }));
  return changeLists(withTasks, listIds, now, (list) => (list.deleted || list.archivedAt ? list : { ...list, archivedAt: now }));
}

/** Brings back a list and the archived tasks in it. */
export function restoreArchived(state: ListsState, now: string, listId: string): ListsState {
  const taskIds = state.tasks.filter((task) => task.sectionId === listId && task.archivedAt && !task.deleted).map((task) => task.id);
  const withTasks = changeTasks(state, taskIds, now, (task) => ({ ...task, archivedAt: undefined }));
  return changeLists(withTasks, [listId], now, (list) => (list.archivedAt ? { ...list, archivedAt: undefined } : list));
}

/** Undo for a paste. A list it created goes too, unless something else was added to it since. */
export function removeImported(state: ListsState, now: string, listIds: string[], taskIds: string[]): ListsState {
  const next = deleteTasks(state, now, taskIds);
  const emptied = listIds.filter((listId) => !liveTasksIn(next, listId).length);
  return changeLists(next, emptied, now, (list) => (list.deleted ? list : { ...list, deleted: true }));
}

/** Swaps in another copy, such as a backup. What it leaves out is deleted on synced devices as well. */
export function replaceLists(state: ListsState, now: string, incoming: ListsState): ListsState {
  const listIds = new Set(incoming.sections.map((list) => list.id));
  const taskIds = new Set(incoming.tasks.map((task) => task.id));
  return {
    version: 1,
    settings: { ...incoming.settings, updatedAt: now },
    sections: [
      ...incoming.sections.map((list) => ({ ...list, updatedAt: now })),
      ...state.sections.filter((list) => !listIds.has(list.id)).map((list) => (list.deleted ? list : { ...list, deleted: true, updatedAt: now })),
    ],
    tasks: [
      ...incoming.tasks.map((task) => ({ ...task, updatedAt: now })),
      ...state.tasks.filter((task) => !taskIds.has(task.id)).map((task) => (task.deleted ? task : { ...task, deleted: true, updatedAt: now })),
    ],
  };
}

export interface ListsChange {
  lists: TaskList[];
  tasks: Task[];
  settings?: ListsSettings;
}

/** What one edit touched, so sync only sends that. */
export function describeChange(previous: ListsState, next: ListsState): ListsChange {
  const previousLists = new Map(previous.sections.map((list) => [list.id, list]));
  const previousTasks = new Map(previous.tasks.map((task) => [task.id, task]));
  return {
    lists: next.sections.filter((list) => previousLists.get(list.id) !== list),
    tasks: next.tasks.filter((task) => previousTasks.get(task.id) !== task),
    ...(next.settings !== previous.settings ? { settings: next.settings } : {}),
  };
}
