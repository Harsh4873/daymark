import { describe, expect, it } from 'vitest';
import { INBOX_ID } from './model';
import { list, lists, task } from './test-lists';
import { describeDue, getTasksFinishedOn, getTodayTasks, isTaskDone, type TodayTask } from './today';

const TODAY = '2026-07-12';
/** Local noon, so the tests pass in every time zone. */
const noon = (day: number) => new Date(2026, 6, day, 12).toISOString();
const finished = (day: number) => ({ done: true, completedAt: noon(day) });
const ids = (items: TodayTask[]) => items.map((item) => item.task.id);

const groceries = list('groceries', { title: 'Groceries', order: 2000 });
const daily = list('daily', { title: 'Daily', order: 3000, kind: 'routine' });
const inbox = list(INBOX_ID, { title: 'Inbox' });

describe('getTodayTasks', () => {
  it('sorts timed tasks into the parts of the day, and the rest under their lists', () => {
    const today = getTodayTasks(lists([daily, groceries, inbox], [
      task('eggs', { sectionId: 'groceries' }),
      task('vitamins', { sectionId: 'daily', daypart: 'morning' }),
      task('study', { startMin: 840 }),
      task('call', { daypart: 'evening' }),
      task('loose'),
    ]), TODAY);
    expect(ids(today.slots.morning)).toEqual(['vitamins']);
    expect(ids(today.slots.afternoon)).toEqual(['study']);
    expect(ids(today.slots.evening)).toEqual(['call']);
    expect(today.lists.map((group) => [group.list.title, ids(group.tasks)])).toEqual([
      ['Inbox', ['loose']], ['Groceries', ['eggs']],
    ]);
    expect(today).toMatchObject({ done: 0, left: 5 });
  });

  it('puts clock times first, in order', () => {
    const today = getTodayTasks(lists([inbox], [
      task('whenever', { daypart: 'morning', order: 1 }),
      task('nine', { startMin: 540, order: 2 }),
      task('seven', { startMin: 420, order: 3 }),
    ]), TODAY);
    expect(ids(today.slots.morning)).toEqual(['seven', 'nine', 'whenever']);
  });

  it('keeps what was finished today and hides what was finished before', () => {
    const today = getTodayTasks(lists([inbox], [
      task('open'),
      task('just-done', { order: 2000, ...finished(12) }),
      task('old', { order: 3000, ...finished(11) }),
    ]), TODAY);
    expect(ids(today.lists[0].tasks)).toEqual(['open', 'just-done']);
    expect(today).toMatchObject({ done: 1, left: 1 });
  });

  it('starts a daily list over every day', () => {
    const state = lists([daily], [
      task('yesterday', { sectionId: 'daily', ...finished(11) }),
      task('today', { sectionId: 'daily', order: 2000, ...finished(12) }),
    ]);
    expect(getTodayTasks(state, TODAY).lists[0].tasks.map((item) => item.done)).toEqual([false, true]);
    expect(isTaskDone(state.tasks[0], groceries, TODAY)).toBe(true);
    expect(isTaskDone(state.tasks[0], daily, TODAY)).toBe(false);
  });

  it('skips deleted tasks, deleted lists and blank titles', () => {
    const today = getTodayTasks(lists([inbox, list('gone', { deleted: true })], [
      task('deleted', { deleted: true }),
      task('blank', { title: '  ' }),
      task('orphan', { sectionId: 'gone' }),
    ]), TODAY);
    expect(today).toMatchObject({ lists: [], done: 0, left: 0 });
  });
});

describe('getTasksFinishedOn', () => {
  it('lists what was finished on an earlier day, without daily lists', () => {
    const state = lists([inbox, daily], [
      task('a', finished(11)),
      task('b', finished(12)),
      task('c', { sectionId: 'daily', ...finished(11) }),
      task('d', { deleted: true, ...finished(11) }),
    ]);
    expect(ids(getTasksFinishedOn(state, '2026-07-11'))).toEqual(['a']);
  });
});

describe('describeDue', () => {
  it('uses plain words near today and a date otherwise', () => {
    const today = new Date(2026, 6, 12, 23, 30);
    const due = (day: string) => describeDue(day, today);
    expect(due('2026-07-12')).toEqual({ text: 'due today', late: false });
    expect(due('2026-07-13')).toEqual({ text: 'due tomorrow', late: false });
    expect(due('2026-07-20')).toEqual({ text: 'due Jul 20', late: false });
    expect(due('2026-07-11')).toEqual({ text: 'was due yesterday', late: true });
    expect(due('2026-07-01')).toEqual({ text: 'was due Jul 1', late: true });
  });
});
