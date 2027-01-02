import { describe, expect, it } from 'vitest';
import {
  addList,
  addTask,
  countTimer,
  deleteList,
  deleteTasks,
  describeChange,
  importLists,
  moveList,
  moveTask,
  removeImported,
  replaceLists,
  restoreList,
  restoreTasks,
  setTasksDone,
  toggleTask,
  updateList,
  updateTask,
} from './edits';
import { INBOX_ID, liveLists, liveTasks, type ListsState } from './model';
import { sortByOrder } from './order';
import { LATER, NOW, inbox, list, lists, task } from './test-lists';

const work = list('work', { order: 2000 });

function three() {
  return lists([inbox, work], [
    task('a', { order: 1000 }),
    task('b', { order: 2000 }),
    task('c', { order: 3000 }),
  ]);
}

const idsIn = (state: ListsState, listId: string) => (
  sortByOrder(liveTasks(state).filter((item) => item.sectionId === listId)).map((item) => item.id)
);
const find = (state: ListsState, id: string) => state.tasks.find((item) => item.id === id);

describe('lists', () => {
  it('adds a list at the end, and names one left blank', () => {
    const state = addList(three(), LATER, { id: 'new', title: '  Groceries ', color: '#5a8a8a' });
    expect(sortByOrder(liveLists(state)).map((item) => item.title)).toEqual(['Inbox', 'work', 'Groceries']);
    expect(state.sections[2]).toMatchObject({ color: '#5a8a8a', updatedAt: LATER });
    expect(addList(three(), LATER, { id: 'new', title: ' ' }).sections[2].title).toBe('New list');
    expect(addList(three(), LATER, { id: 'new', title: '', kind: 'routine' }).sections[2]).toMatchObject({
      title: 'Daily routine', kind: 'routine',
    });
  });

  it('keeps the old name when it is cleared, and drops a daily setting', () => {
    const daily = lists([list('work', { kind: 'routine' })]);
    expect(updateList(daily, LATER, 'work', { title: '  ' })).toBe(daily);
    const changed = updateList(daily, LATER, 'work', { title: 'Job', kind: undefined }).sections[0];
    expect(changed.title).toBe('Job');
    expect('kind' in changed).toBe(false);
  });

  it('moves a list one place at a time', () => {
    const state = lists([list('one'), list('two', { order: 2000 }), list('three', { order: 3000 })]);
    const names = (next: ListsState) => sortByOrder(next.sections).map((item) => item.id);
    expect(names(moveList(state, LATER, 'three', -1))).toEqual(['one', 'three', 'two']);
    expect(names(moveList(state, LATER, 'one', 1))).toEqual(['two', 'one', 'three']);
    expect(moveList(state, LATER, 'one', -1)).toBe(state);
    expect(moveList(state, LATER, 'three', 1)).toBe(state);
  });

  it('deletes a list with its tasks, and brings back only what was in it', () => {
    const state = lists([inbox, work], [
      task('a', { sectionId: 'work' }),
      task('gone', { sectionId: 'work', deleted: true }),
      task('b'),
    ]);
    const deleted = deleteList(state, LATER, 'work');
    expect(liveLists(deleted).map((item) => item.id)).toEqual([INBOX_ID]);
    expect(liveTasks(deleted).map((item) => item.id)).toEqual(['b']);
    // Deleted items stay in the data so other devices drop them too.
    expect(deleted.tasks).toHaveLength(3);

    const restored = restoreList(deleted, LATER, 'work', ['a']);
    expect(liveTasks(restored).map((item) => item.id)).toEqual(['a', 'b']);
    expect(liveLists(restored)).toHaveLength(2);
  });
});

describe('tasks', () => {
  it('adds a task at the end, or right after another one', () => {
    const last = addTask(three(), LATER, INBOX_ID, { id: 'd', title: ' New ' });
    expect(idsIn(last, INBOX_ID)).toEqual(['a', 'b', 'c', 'd']);
    expect(find(last, 'd')).toMatchObject({ title: 'New', done: false, notes: '' });
    expect(idsIn(addTask(three(), LATER, INBOX_ID, { id: 'd', title: 'New' }, 'a'), INBOX_ID)).toEqual(['a', 'd', 'b', 'c']);
    expect(idsIn(addTask(three(), LATER, INBOX_ID, { id: 'd', title: 'New' }, 'c'), INBOX_ID)).toEqual(['a', 'b', 'c', 'd']);

    const state = three();
    expect(addTask(state, LATER, 'missing', { id: 'd', title: 'New' })).toBe(state);
  });

  it('moves a task within a list and into another one', () => {
    expect(idsIn(moveTask(three(), LATER, 'a', INBOX_ID, null), INBOX_ID)).toEqual(['b', 'c', 'a']);
    expect(idsIn(moveTask(three(), LATER, 'c', INBOX_ID, 'a'), INBOX_ID)).toEqual(['c', 'a', 'b']);
    const moved = moveTask(three(), LATER, 'a', 'work', null);
    expect([idsIn(moved, INBOX_ID), idsIn(moved, 'work')]).toEqual([['b', 'c'], ['a']]);
  });

  it('leaves everything alone when a move changes nothing', () => {
    const state = three();
    expect(moveTask(state, LATER, 'a', 'missing', null)).toBe(state);
    expect(moveTask(state, LATER, 'missing', INBOX_ID, null)).toBe(state);
    expect(moveTask(state, LATER, 'a', INBOX_ID, 'a')).toBe(state);
    expect(moveTask(state, LATER, 'c', INBOX_ID, null)).toBe(state);
  });

  it('spreads tasks out again once there is no room between two of them', () => {
    const tight = lists([inbox], [
      task('a', { order: 1 }),
      task('b', { order: 1 + 1e-8 }),
      task('c', { order: 5 }),
    ]);
    const moved = moveTask(tight, LATER, 'c', INBOX_ID, 'b');
    expect(idsIn(moved, INBOX_ID)).toEqual(['a', 'c', 'b']);
    expect(sortByOrder(moved.tasks).map((item) => item.order)).toEqual([1000, 2000, 3000]);
  });

  it('puts an edited task at the end of the list it moves to', () => {
    const state = lists([inbox, work], [task('a'), task('b', { sectionId: 'work', order: 4000 })]);
    const moved = updateTask(state, LATER, 'a', { sectionId: 'work', title: 'Changed', due: '2026-07-20' });
    expect(idsIn(moved, 'work')).toEqual(['b', 'a']);
    expect(find(moved, 'a')).toMatchObject({ title: 'Changed', due: '2026-07-20', updatedAt: LATER });

    const cleared = updateTask(moved, LATER, 'a', { due: undefined });
    expect('due' in (find(cleared, 'a') ?? {})).toBe(false);
    expect(updateTask(cleared, LATER, 'a', { title: 'Changed' })).toBe(cleared);

    const invalidMove = updateTask(cleared, LATER, 'a', { sectionId: 'missing' });
    expect(find(invalidMove, 'a')?.sectionId).toBe('work');
    expect(invalidMove).toBe(cleared);
  });

  it('records when a task was checked, and forgets it when unchecked', () => {
    const checked = setTasksDone(three(), LATER, ['a'], true);
    expect(find(checked, 'a')).toMatchObject({ done: true, completedAt: LATER });
    const unchecked = find(setTasksDone(checked, LATER, ['a'], false), 'a');
    expect(unchecked?.done).toBe(false);
    expect(unchecked && 'completedAt' in unchecked).toBe(false);
  });

  it('checks a daily task again the next day instead of unchecking it', () => {
    const day = (date: number) => new Date(2026, 6, date, 9);
    let state = lists([list('daily', { kind: 'routine' })], [task('water', { sectionId: 'daily' })]);
    state = toggleTask(state, NOW, 'water', day(12));
    expect(find(state, 'water')?.done).toBe(true);
    state = toggleTask(state, LATER, 'water', day(13));
    expect(find(state, 'water')).toMatchObject({ done: true, completedAt: day(13).toISOString() });
    state = toggleTask(state, LATER, 'water', day(13));
    expect(find(state, 'water')?.done).toBe(false);
  });

  it('deletes and restores tasks, and counts finished timers', () => {
    const deleted = deleteTasks(three(), LATER, ['a', 'b']);
    expect(liveTasks(deleted).map((item) => item.id)).toEqual(['c']);
    expect(liveTasks(restoreTasks(deleted, LATER, ['a'])).map((item) => item.id)).toEqual(['a', 'c']);
    expect(find(countTimer(countTimer(three(), NOW, 'a'), LATER, 'a'), 'a')?.pomodoroCompleted).toBe(2);
    expect(countTimer(deleted, LATER, 'a')).toBe(deleted);
  });
});

describe('pasted lists', () => {
  it('adds to a list with the same name and makes the ones that are missing', () => {
    const { state, listIds, taskIds } = importLists(three(), LATER, [
      { title: 'WORK', tasks: [{ title: 'Email' }] },
      { title: 'Trip', kind: 'routine', tasks: [{ title: 'Pack', done: true, daypart: 'morning' }, { title: ' ' }] },
      { title: 'Empty', tasks: [] },
    ]);
    expect(liveLists(state).map((item) => item.title)).toEqual(['Inbox', 'work', 'Trip']);
    expect(listIds).toHaveLength(1);
    expect(taskIds).toHaveLength(2);
    expect(find(state, taskIds[0])).toMatchObject({ sectionId: 'work', title: 'Email', order: 1000 });
    expect(find(state, taskIds[1])).toMatchObject({ done: true, completedAt: LATER, daypart: 'morning' });
  });

  it('can skip tasks that are already on the list', () => {
    const incoming = [{ title: 'Inbox', tasks: [{ title: 'A' }, { title: 'new' }, { title: 'New' }] }];
    expect(importLists(three(), LATER, incoming, { skipDuplicates: true }).taskIds).toHaveLength(1);
    expect(importLists(three(), LATER, incoming).taskIds).toHaveLength(3);

    const state = three();
    expect(importLists(state, LATER, [{ title: 'Inbox', tasks: [{ title: 'a' }] }], { skipDuplicates: true }).state).toBe(state);

    const archived = { ...state, tasks: state.tasks.map((item) => (item.id === 'a' ? { ...item, archivedAt: NOW } : item)) };
    expect(importLists(archived, LATER, [{ title: 'Inbox', tasks: [{ title: 'a' }] }], { skipDuplicates: true }).taskIds).toHaveLength(1);
  });

  it('undoes a paste, but keeps a new list that got something else since', () => {
    const { state, listIds, taskIds } = importLists(three(), NOW, [{ title: 'Trip', tasks: [{ title: 'Pack' }] }]);
    const undone = removeImported(state, LATER, listIds, taskIds);
    expect(liveLists(undone).map((item) => item.title)).toEqual(['Inbox', 'work']);
    expect(liveTasks(undone)).toHaveLength(3);

    const added = addTask(state, LATER, listIds[0], { id: 'later', title: 'Tickets' });
    const kept = removeImported(added, LATER, listIds, taskIds);
    expect(liveLists(kept).map((item) => item.title)).toEqual(['Inbox', 'work', 'Trip']);
    expect(idsIn(kept, listIds[0])).toEqual(['later']);
  });
});

describe('replacing everything', () => {
  it('deletes what the new copy leaves out, and can be undone', () => {
    const before = three();
    const after = replaceLists(before, LATER, lists([inbox], [task('b', { title: 'Kept' })]));
    expect(liveLists(after).map((item) => item.id)).toEqual([INBOX_ID]);
    expect(liveTasks(after).map((item) => item.title)).toEqual(['Kept']);
    expect(after.tasks).toHaveLength(3);
    expect(after.tasks.every((item) => item.updatedAt === LATER)).toBe(true);

    const undone = replaceLists(after, LATER, before);
    expect(liveLists(undone).map((item) => item.id)).toEqual([INBOX_ID, 'work']);
    expect(liveTasks(undone).map((item) => item.title)).toEqual(['a', 'b', 'c']);

    const withOldTombstone = lists([inbox], [task('gone', { deleted: true, updatedAt: NOW })]);
    const replaced = replaceLists(withOldTombstone, LATER, lists([inbox], []));
    expect(find(replaced, 'gone')?.updatedAt).toBe(NOW);
  });
});

describe('describeChange', () => {
  it('names only what an edit touched', () => {
    const before = three();
    const renamed = updateList(before, LATER, 'work', { title: 'Job' });
    expect(describeChange(before, renamed)).toEqual({ lists: [renamed.sections[1]], tasks: [] });
    const checked = setTasksDone(before, LATER, ['b'], true);
    expect(describeChange(before, checked)).toEqual({ lists: [], tasks: [find(checked, 'b')] });
  });
});
