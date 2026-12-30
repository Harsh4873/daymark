import { toDateKey } from './dates';
import { daypartForMinutes } from './day-slots';
import { createHabit } from './habitTemplates';
import { lookFields, suggestLook, type HabitLook } from './habitLook';
import { glyphOf, type HabitGlyphId } from './icons';
import { INBOX_ID, type ListsState, type Task, type TaskList } from './lists/model';
import { sortByOrder } from './lists/order';
import { readLeadingTime, taskDaypart } from './lists/task-time';
import type { Habit, TimeSlot } from './model';

/**
 * Daily things that were saved as tasks, such as a routine pasted into Slate
 * under "7:30 - 12", "12 - 5" and "5 - 10", turned into real habits.
 */

export interface RoutineItem {
  task: Task;
  list: TaskList;
  name: string;
  slot: TimeSlot;
  look: HabitLook;
  /** Checked today, so the new habit starts checked today too. */
  checkedToday: boolean;
  /** A habit with this name is already there. The task is put away and no second habit is made. */
  existing?: Habit;
}

export interface RoutineGroup {
  list: TaskList;
  items: RoutineItem[];
}

const SLOT_WORDS: Array<[RegExp, TimeSlot]> = [
  [/\b(morning|sunrise|wake|am)\b/, 'morning'],
  [/\b(afternoon|midday|noon|lunch)\b/, 'afternoon'],
  [/\b(evening|night|tonight|bed ?time|pm|sunset)\b/, 'evening'],
];

const CLOCK = /(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/i;

/**
 * The time a list's title starts at, in minutes. "7:30 - 12" starts at 7:30 in
 * the morning. A bare hour from 1 to 11 can be either half of the day, so the
 * first one at or after `after` is used: under "12 - 5", a list called
 * "5 - 10" means 5 in the evening.
 */
export function titleStartMinutes(title: string, after?: number): number | undefined {
  const match = title.replace(/^#+\s*/, '').match(CLOCK);
  if (!match || !/^\s*#*\s*\d/.test(title)) return undefined;
  const hour = Number(match[1]);
  const minute = match[2] ? Number(match[2]) : 0;
  if (hour > 23 || minute > 59) return undefined;
  const half = match[3]?.toLowerCase().startsWith('p') ? 'pm' : match[3] ? 'am' : undefined;
  if (hour > 12 || hour === 0) return hour * 60 + minute;
  if (half) return ((hour % 12) + (half === 'pm' ? 12 : 0)) * 60 + minute;
  if (hour === 12) return 12 * 60 + minute;
  const morning = hour * 60 + minute;
  const evening = (hour + 12) * 60 + minute;
  if (after !== undefined) return morning >= after ? morning : evening;
  // On its own, 5 to 11 reads as the morning and 1 to 4 as the afternoon.
  return hour >= 5 ? morning : evening;
}

/** Only a short title like "Morning", "AM routine" or "Evening habits" counts, not a sentence that happens to say "am". */
function slotFromWords(title: string): TimeSlot | undefined {
  const text = title.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').trim();
  if (!text || text.split(/\s+/).length > 3) return undefined;
  return SLOT_WORDS.find(([pattern]) => pattern.test(text))?.[1];
}

/** The part of the day each list's title points to, worked out in list order. */
export function listSlots(lists: TaskList[]): Map<string, TimeSlot> {
  const slots = new Map<string, TimeSlot>();
  let previous: number | undefined;
  for (const list of sortByOrder(lists)) {
    const start = titleStartMinutes(list.title, previous);
    if (start !== undefined) {
      previous = start;
      slots.set(list.id, daypartForMinutes(start));
      continue;
    }
    const worded = slotFromWords(list.title);
    if (worded) slots.set(list.id, worded);
  }
  return slots;
}

function cleanName(title: string) {
  const name = readLeadingTime(title).title.replace(/\s+/g, ' ').trim();
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : '';
}

function checkedOn(task: Task) {
  return toDateKey(new Date(task.completedAt ?? task.updatedAt));
}

/**
 * Tasks that are really daily habits: every task in a list that starts over
 * each day or whose title is a time of day, and tasks added to a part of
 * Today that are still open or were checked today.
 */
export function findRoutineItems(lists: ListsState, habits: Habit[], todayKey: string): RoutineGroup[] {
  const live = sortByOrder(lists.sections.filter((list) => !list.deleted && !list.archivedAt));
  const slots = listSlots(live);
  const byName = new Map(habits.filter((habit) => !habit.archivedAt).map((habit) => [habit.name.trim().toLowerCase(), habit]));
  const taken = new Set<HabitGlyphId>(habits.filter((habit) => !habit.archivedAt).map(glyphOf));
  const groups: RoutineGroup[] = [];

  for (const list of live) {
    const routine = list.kind === 'routine' || slots.has(list.id);
    const tasks = sortByOrder(lists.tasks.filter((task) => (
      task.sectionId === list.id && !task.deleted && !task.archivedAt && task.title.trim()
    )));
    const items: RoutineItem[] = [];
    for (const task of tasks) {
      const timed = taskDaypart(task);
      const checkedToday = task.done && checkedOn(task) === todayKey;
      if (!routine && (!timed || (task.done && !checkedToday))) continue;
      const name = cleanName(task.title);
      if (!name) continue;
      const slot: TimeSlot = timed ?? slots.get(list.id) ?? 'anytime';
      const existing = byName.get(name.toLowerCase());
      const look = existing
        ? { glyph: glyphOf(existing), color: existing.color, category: existing.category }
        : suggestLook(name, slot, taken);
      if (!existing) taken.add(look.glyph);
      items.push({ task, list, name, slot, look, checkedToday, existing });
    }
    if (items.length) groups.push({ list, items });
  }
  return groups;
}

export interface RoutineMove {
  habits: Habit[];
  checkedHabitIds: string[];
  taskIds: string[];
  /** Lists left with nothing in them. The Inbox is never put away, since new tasks land there. */
  listIds: string[];
}

/** The habits to add and the tasks and lists to put away, for the items chosen. */
export function planRoutineMove(lists: ListsState, groups: RoutineGroup[], chosen: ReadonlySet<string>, todayKey: string): RoutineMove {
  const habits: Habit[] = [];
  const checkedHabitIds: string[] = [];
  const taskIds: string[] = [];
  const madeByName = new Map<string, Habit>();

  for (const group of groups) {
    for (const item of group.items) {
      if (!chosen.has(item.task.id)) continue;
      taskIds.push(item.task.id);
      const key = item.name.toLowerCase();
      const target = item.existing ?? madeByName.get(key);
      if (target) {
        if (item.checkedToday && !item.existing) checkedHabitIds.push(target.id);
        continue;
      }
      const habit = createHabit({
        name: item.name,
        timeSlot: item.slot,
        startDate: todayKey,
        ...lookFields(item.look),
      });
      madeByName.set(key, habit);
      habits.push(habit);
      if (item.checkedToday) checkedHabitIds.push(habit.id);
    }
  }

  const moving = new Set(taskIds);
  const listIds = groups
    .map((group) => group.list.id)
    .filter((listId) => listId !== INBOX_ID && !lists.tasks.some((task) => (
      task.sectionId === listId && !task.deleted && !task.archivedAt && task.title.trim() && !moving.has(task.id)
    )));

  return { habits, checkedHabitIds: [...new Set(checkedHabitIds)], taskIds, listIds };
}
