import { toDateKey } from '../dates';
import { DAYPARTS, type Daypart } from '../day-slots';
import type { ListsState, Task, TaskList } from './model';
import { sortByOrder } from './order';
import { taskDaypart } from './task-time';

export interface TodayTask {
  task: Task;
  list?: TaskList;
  done: boolean;
}

export interface TodayListGroup {
  list: TaskList;
  tasks: TodayTask[];
}

export interface TodayTasks {
  slots: Record<Daypart, TodayTask[]>;
  /** Tasks without a time of day, under the list they belong to. */
  lists: TodayListGroup[];
  done: number;
  left: number;
}

function checkedOn(task: Task) {
  return toDateKey(new Date(task.completedAt ?? task.updatedAt));
}

/** A list that repeats every day only counts checks made today. */
export function isTaskDone(task: Task, list: TaskList | undefined, todayKey: string) {
  if (!task.done) return false;
  return list?.kind !== 'routine' || checkedOn(task) === todayKey;
}

function byClock(left: TodayTask, right: TodayTask) {
  return (left.task.startMin ?? 1440) - (right.task.startMin ?? 1440);
}

/**
 * What Today shows: everything still open, plus what was finished today.
 * Tasks finished on an earlier day stay on the Lists page.
 */
export function getTodayTasks(state: ListsState, todayKey: string): TodayTasks {
  const lists = sortByOrder(state.sections.filter((list) => !list.deleted && !list.archivedAt));
  const listsById = new Map(lists.map((list) => [list.id, list]));
  const putAway = new Set(state.sections.filter((list) => list.archivedAt).map((list) => list.id));
  const slots: Record<Daypart, TodayTask[]> = { morning: [], afternoon: [], evening: [] };
  const untimed = new Map<string, TodayTask[]>();
  let done = 0;
  let left = 0;

  const listPosition = new Map(lists.map((list, index) => [list.id, index]));
  const ordered = sortByOrder(state.tasks).sort((first, second) => (
    (listPosition.get(first.sectionId) ?? lists.length) - (listPosition.get(second.sectionId) ?? lists.length)
  ));

  for (const task of ordered) {
    if (task.deleted || task.archivedAt || putAway.has(task.sectionId) || !task.title.trim()) continue;
    const list = listsById.get(task.sectionId);
    const item: TodayTask = { task, list, done: isTaskDone(task, list, todayKey) };
    if (item.done && checkedOn(task) !== todayKey) continue;

    const daypart = taskDaypart(task);
    if (daypart) slots[daypart].push(item);
    else if (list) untimed.set(list.id, [...(untimed.get(list.id) ?? []), item]);
    else continue;

    if (item.done) done += 1;
    else left += 1;
  }

  for (const daypart of DAYPARTS) slots[daypart].sort(byClock);

  return {
    slots,
    lists: lists
      .filter((list) => untimed.has(list.id))
      .map((list) => ({ list, tasks: untimed.get(list.id) ?? [] })),
    done,
    left,
  };
}

/**
 * Tasks finished on an earlier day. Lists that start over every day only
 * remember their latest check, so they are left out instead of shown half full.
 */
export function getTasksFinishedOn(state: ListsState, dateKey: string): TodayTask[] {
  const listsById = new Map(state.sections.filter((list) => !list.deleted).map((list) => [list.id, list]));
  return sortByOrder(state.tasks)
    .filter((task) => !task.deleted && !task.archivedAt && task.done && task.title.trim() && checkedOn(task) === dateKey)
    .map((task) => ({ task, list: listsById.get(task.sectionId), done: true }))
    .filter(({ list }) => list?.kind !== 'routine');
}

export function describeDue(due: string, today = new Date()) {
  const todayKey = toDateKey(today);
  const [year, month, day] = due.split('-').map(Number);
  const date = new Date(year, month - 1, day, 12);
  const daysAway = Math.round((Date.UTC(year, month - 1, day)
    - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86_400_000);
  const label = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  if (due < todayKey) return { text: daysAway === -1 ? 'was due yesterday' : `was due ${label}`, late: true };
  if (daysAway === 0) return { text: 'due today', late: false };
  return { text: daysAway === 1 ? 'due tomorrow' : `due ${label}`, late: false };
}
