import { describe, expect, it } from 'vitest';
import type { ListsState, Task } from './model';
import { ORDER_GAP, needsRebalance, orderBetween, rebalanced, sortByOrder } from './order';
import {
  assembleCloudLists,
  isCloudRoot,
  mergeLists,
  resolveInitialLists,
  selectNewer,
  serializeRoot,
  timestampAfterState,
} from './sync-core';
import { parseListsState } from './parse';
import { NOW, inbox, list, lists, task } from './test-lists';

const on = (day: number) => `2026-07-${String(day).padStart(2, '0')}T10:00:00.000Z`;
const tasks = (...items: Task[]) => lists([inbox], items);
const titles = (state: ListsState) => Object.fromEntries(state.tasks.map((item) => [item.id, item.title]));

describe('selectNewer', () => {
  it('keeps the later edit, whichever side it is on', () => {
    const older = task('a', { title: 'old', updatedAt: on(1) });
    const newer = task('a', { title: 'new', updatedAt: on(2) });
    expect(selectNewer(older, newer)).toBe(newer);
    expect(selectNewer(newer, older)).toBe(newer);
  });

  it('picks the same copy on every device when the times are equal', () => {
    const left = task('a', { title: 'apple' });
    const right = task('a', { title: 'zebra' });
    expect(selectNewer(left, right)).toBe(selectNewer(right, left));
  });

  it('lets a later delete win over an edit', () => {
    const edited = task('a', { title: 'edited', updatedAt: on(2) });
    const deleted = task('a', { deleted: true, updatedAt: on(3) });
    expect(selectNewer(edited, deleted).deleted).toBe(true);
  });
});

describe('timestampAfterState', () => {
  it('stamps an edit after everything seen so far, even from a device with a fast clock', () => {
    const fast = tasks(task('a', { updatedAt: '2036-07-01T10:00:00.000Z' }));
    expect(timestampAfterState(fast, Date.parse(NOW))).toBe('2036-07-01T10:00:00.001Z');
  });

  it('uses the real time when that is later', () => {
    expect(timestampAfterState(tasks(task('a')), Date.parse(on(20)))).toBe(on(20));
  });
});

describe('mergeLists', () => {
  it('keeps what only one side has, and the later edit of what both have', () => {
    const local = tasks(
      task('mine', { title: 'only here' }),
      task('both-a', { title: 'mine is later', updatedAt: on(5) }),
      task('both-b', { title: 'mine is older', updatedAt: on(1) }),
    );
    const remote = tasks(
      task('theirs', { title: 'only there' }),
      task('both-a', { title: 'theirs is older', updatedAt: on(2) }),
      task('both-b', { title: 'theirs is later', updatedAt: on(4) }),
    );
    expect(titles(mergeLists(local, remote))).toEqual({
      mine: 'only here', theirs: 'only there', 'both-a': 'mine is later', 'both-b': 'theirs is later',
    });
  });

  it('spreads a deleted list, and keeps the later settings', () => {
    const local = lists([list('work', { deleted: true, updatedAt: on(20) })]);
    local.settings = { ...local.settings, hideCompleted: true, updatedAt: on(20) };
    const remote = lists([list('work')]);
    for (const merged of [mergeLists(local, remote), mergeLists(remote, local)]) {
      expect(merged.sections[0].deleted).toBe(true);
      expect(merged.settings.hideCompleted).toBe(true);
    }
  });
});

describe('resolveInitialLists', () => {
  it('uploads everything to an empty account', () => {
    const local = tasks(task('a'));
    expect(resolveInitialLists(local, null)).toEqual({
      state: local, uploadLists: local.sections, uploadTasks: local.tasks, uploadRoot: true,
    });
  });

  it('uploads only what the cloud is missing or has an older copy of', () => {
    const local = tasks(
      task('same'),
      task('only-here'),
      task('newer-here', { title: 'mine', updatedAt: on(20) }),
      task('older-here', { title: 'mine', updatedAt: on(1) }),
    );
    const cloud = tasks(
      task('same'),
      task('only-there'),
      task('newer-here', { title: 'theirs' }),
      task('older-here', { title: 'theirs' }),
    );
    const result = resolveInitialLists(local, cloud);
    expect(result.uploadTasks.map((item) => item.id)).toEqual(['only-here', 'newer-here']);
    expect(result.uploadLists).toEqual([]);
    expect(result.uploadRoot).toBe(false);
    expect(titles(result.state)).toEqual({
      same: 'same', 'only-here': 'only-here', 'only-there': 'only-there', 'newer-here': 'mine', 'older-here': 'theirs',
    });
  });
});

describe('cloud documents', () => {
  it('writes a root document it accepts back', () => {
    const { settings } = tasks();
    const root = serializeRoot(settings);
    expect(isCloudRoot(root)).toBe(true);
    expect(root.updatedAt).toBe(settings.updatedAt);
    expect(parseListsState(assembleCloudLists(root, [inbox], [task('a')]))).toEqual(tasks(task('a')));
  });

  it('refuses anything else', () => {
    for (const bad of [null, {}, { schemaVersion: 2, settings: {}, updatedAt: NOW }, { schemaVersion: 1, updatedAt: NOW }]) {
      expect(isCloudRoot(bad)).toBe(false);
    }
  });
});

describe('order', () => {
  it('finds a place at the start, in the middle and at the end', () => {
    expect(orderBetween(undefined, undefined)).toBe(ORDER_GAP);
    expect(orderBetween(2000, undefined)).toBe(3000);
    expect(orderBetween(undefined, 1000)).toBe(0);
    expect(orderBetween(1000, 2000)).toBe(1500);
  });

  it('notices when two neighbors have no room between them', () => {
    expect(needsRebalance(1000, 2000)).toBe(false);
    expect(needsRebalance(1000, 1000 + 1e-9)).toBe(true);
    expect(needsRebalance(undefined, 1000)).toBe(false);
  });

  it('sorts equal positions by id, and spaces a list out as it is arranged', () => {
    const items = [{ id: 'b', order: 10 }, { id: 'a', order: 10 }, { id: 'c', order: 5 }];
    expect(sortByOrder(items).map((item) => item.id)).toEqual(['c', 'a', 'b']);
    expect([...rebalanced(items)]).toEqual([['b', 1000], ['a', 2000], ['c', 3000]]);
  });
});
