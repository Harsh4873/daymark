import { describe, expect, it } from 'vitest';
import savedLists from '../../tests/fixtures/saved-lists.json';
import { INBOX_ID, createInitialLists } from './model';
import { parseListsState } from './parse';
import { buildListsEnvelope, readListsEnvelope } from './store';
import { NOW, inbox, list, lists, task } from './test-lists';

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function saved() {
  return copy(lists([inbox], [
    task('reading', { title: 'Finish the reading', due: '2026-07-12', priority: 'high' }),
    task('invoice', { title: 'Send the invoice', order: 2000, notes: 'Attach the signed copy.' }),
    task('laundry', { title: 'Laundry', order: 3000, done: true, completedAt: NOW }),
  ])) as unknown as { [key: string]: unknown; sections: Array<Record<string, unknown>>; tasks: Array<Record<string, unknown>> };
}

describe('a new device', () => {
  it('starts with one empty Inbox that never wins over a real edit', () => {
    const state = createInitialLists();
    expect(state.tasks).toEqual([]);
    expect(state.sections.map((item) => [item.id, item.title])).toEqual([[INBOX_ID, 'Inbox']]);
    expect(Date.parse(state.sections[0].updatedAt)).toBe(0);
    expect(Date.parse(state.settings.updatedAt)).toBe(0);
  });
});

describe('parseListsState', () => {
  it('reads every detail back', () => {
    const everything = lists(
      [list('daily', { kind: 'routine', collapsed: true }), list('gone', { order: 2000, deleted: true })],
      [task('a', {
        sectionId: 'daily', notes: 'Note', due: '2026-07-20', priority: 'low', daypart: 'evening', startMin: 1140,
        durationMin: 45, pomodoroCompleted: 3, color: '#5a8a8a', points: 20, done: true, completedAt: NOW,
      })],
    );
    expect(parseListsState(copy(everything))).toEqual(everything);
  });

  it('refuses data it does not understand', () => {
    expect(() => parseListsState(null)).toThrow();
    expect(() => parseListsState({ ...saved(), version: 2 })).toThrow(/version/);
    expect(() => parseListsState({ version: 1, sections: [] })).toThrow(/missing/);
    const twice = saved();
    twice.tasks.push(twice.tasks[0]);
    expect(() => parseListsState(twice)).toThrow(/twice/);
  });

  it('refuses ids the cloud could not store', () => {
    for (const id of ['a/b', '..', '__name__', '', 'x'.repeat(201)]) {
      const bad = saved();
      bad.tasks[0].id = id;
      expect(() => parseListsState(bad), id).toThrow(/can’t be read/);
    }
  });

  it('can skip one bad item and keep the rest', () => {
    const mixed = saved();
    mixed.tasks[0].id = 'a/b';
    mixed.tasks.push({ nothing: true });
    expect(parseListsState(mixed, { skipUnreadable: true }).tasks.map((item) => item.id)).toEqual(['invoice', 'laundry']);
  });

  it('drops details that make no sense', () => {
    const odd = saved();
    delete odd.settings;
    odd.sections[0].color = 'rebeccapurple';
    Object.assign(odd.tasks[0], { priority: 'urgent', due: '2026-02-31', startMin: 5000, daypart: 'midnight', points: -1 });
    const state = parseListsState(odd);
    expect(state.settings).toMatchObject({ theme: 'system', hideCompleted: false });
    expect(state.sections[0].color).toMatch(/^#[0-9a-f]{6}$/);
    expect(state.tasks[0]).toEqual(task('reading', { title: 'Finish the reading' }));
  });

  it('keeps deleted tasks, and tasks whose list has not arrived yet', () => {
    const early = saved();
    early.tasks[0].deleted = true;
    early.tasks[1].sectionId = 'not-here-yet';
    const state = parseListsState(early);
    expect(state.tasks[0].deleted).toBe(true);
    expect(state.tasks[1].sectionId).toBe('not-here-yet');
  });

  it('fills in a missing finish time from the last edit', () => {
    const old = saved();
    delete old.tasks[2].completedAt;
    expect(parseListsState(old).tasks[2].completedAt).toBe(NOW);
  });
});

describe('the saved copy', () => {
  // The Today page on the main site reads this same shape, and tests against the same file.
  it('opens lists saved by Slate and saves them the same way', () => {
    const opened = readListsEnvelope(copy(savedLists));
    expect(opened?.savedAt).toBe(Date.parse(NOW));
    expect(opened?.state.tasks.map((item) => item.title)).toEqual(['Finish the reading', 'Send the invoice', 'Laundry']);
    expect(opened && copy(buildListsEnvelope(opened.state, new Date(NOW)))).toEqual(savedLists);
  });

  it('opens a bare copy from before saves were dated', () => {
    expect(readListsEnvelope(saved())).toMatchObject({ savedAt: 0, state: { version: 1 } });
    expect(readListsEnvelope(null)).toBeNull();
  });
});
