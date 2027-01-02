import { formatFullDate, toDateKey } from './dates';
import { SLOT_LABELS, TIME_SLOTS } from './day-slots';
import type { ListsState } from './lists/model';
import { taskDaypart } from './lists/task-time';
import { getTasksFinishedOn, getTodayTasks, type TodayTask } from './lists/today';
import {
  formatNumber,
  formatValue,
  getEntry,
  getHabitDayAttention,
  getHabitPeriodProgress,
  isHabitActiveOn,
  isHabitScheduledOn,
} from './metrics';
import type { Habit, TrackerState } from './model';

function habitLine(habit: Habit, date: Date, state: TrackerState): string {
  const entry = getEntry(state, habit.id, date);
  if (entry?.skipped) return `- [–] ${habit.name} (skipped)`;
  const progress = getHabitPeriodProgress(habit, date, state);
  const done = getHabitDayAttention(habit, date, state) === 'satisfied';
  const mark = done ? 'x' : ' ';
  if (habit.metric === 'check' && habit.period === 'day') {
    return `- [${mark}] ${habit.name}`;
  }
  const value = habit.period === 'day' ? entry?.value ?? 0 : progress.value;
  const target = habit.direction === 'atMost'
    ? `≤ ${formatValue(progress.target, habit)}`
    : formatValue(progress.target, habit);
  return `- [${mark}] ${habit.name} (${formatNumber(value)} of ${target})`;
}

function taskLine(item: TodayTask): string {
  const title = item.task.title.trim() || 'Untitled task';
  const suffix = item.list && taskDaypart(item.task) ? ` (${item.list.title})` : '';
  return `- [${item.done ? 'x' : ' '}] ${title}${suffix}`;
}

/** Builds a plain-text daily summary suitable for pasting into notes or a journal. */
export function buildDailySummary(
  state: TrackerState,
  lists: ListsState,
  date: Date,
  todayKey: string,
): string {
  const dateKey = toDateKey(date);
  const dateIsToday = dateKey === todayKey;
  const active = state.habits.filter((habit) => isHabitActiveOn(habit, date) && isHabitScheduledOn(habit, date));
  const dailyHabits = active.filter((habit) => habit.period === 'day');
  const flexibleHabits = active.filter((habit) => habit.period !== 'day');
  const todayTasks = dateIsToday ? getTodayTasks(lists, todayKey) : null;
  const finishedPast = dateIsToday ? [] : getTasksFinishedOn(lists, dateKey);

  const lines: string[] = [formatFullDate(date)];

  for (const slot of TIME_SLOTS) {
    const slotHabits = dailyHabits.filter((habit) => habit.timeSlot === slot);
    const slotTasks = slot === 'anytime' ? [] : todayTasks?.slots[slot] ?? [];
    if (!slotHabits.length && !slotTasks.length) continue;
    lines.push('', SLOT_LABELS[slot]);
    slotHabits.forEach((habit) => lines.push(habitLine(habit, date, state)));
    slotTasks.forEach((item) => lines.push(taskLine(item)));
  }

  if (flexibleHabits.length > 0) {
    lines.push('', 'This week or month');
    flexibleHabits.forEach((habit) => lines.push(habitLine(habit, date, state)));
  }

  if (todayTasks && todayTasks.lists.length > 0) {
    for (const group of todayTasks.lists) {
      lines.push('', group.list.title);
      group.tasks.forEach((item) => lines.push(taskLine(item)));
    }
  }

  if (finishedPast.length > 0) {
    lines.push('', 'Finished tasks');
    finishedPast.forEach((item) => lines.push(taskLine(item)));
  }

  if (lines.length === 1) {
    lines.push('', 'Nothing scheduled or finished.');
  }

  return lines.join('\n');
}
