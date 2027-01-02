import { describe, expect, it } from 'vitest';
import { fromDateKey } from './dates';
import { INBOX_ID } from './lists/model';
import { list, lists, task } from './lists/test-lists';
import { createInitialState, type Habit, type TrackerState } from './model';
import { buildDailySummary } from './summary';

const TODAY = '2026-07-12';
const noon = (day: number) => new Date(2026, 6, day, 12).toISOString();

function habit(id: string, overrides: Partial<Habit> = {}): Habit {
  return {
    id,
    name: id,
    category: 'Health',
    icon: 'activity',
    color: '#b8f35b',
    metric: 'check',
    target: 1,
    unit: 'times',
    period: 'day',
    direction: 'atLeast',
    schedule: { type: 'everyday' },
    timeSlot: 'morning',
    increment: 1,
    startDate: '2026-07-01',
    createdAt: noon(1),
    updatedAt: noon(1),
    order: 0,
    ...overrides,
  };
}

function tracker(habits: Habit[], entries: TrackerState['entries'] = {}): TrackerState {
  return { ...createInitialState(), habits, entries };
}

describe('buildDailySummary', () => {
  it('formats habits, tasks, skips and stay-under limits by section', () => {
    const state = tracker(
      [
        habit('walk', { name: 'Walk', timeSlot: 'morning' }),
        habit('pages', { name: 'Read', metric: 'count', target: 20, unit: 'pages', timeSlot: 'evening' }),
        habit('screen', { name: 'Social media', metric: 'duration', target: 60, unit: 'min', direction: 'atMost', timeSlot: 'evening' }),
        habit('stretch', { name: 'Stretch', timeSlot: 'afternoon' }),
      ],
      {
        [TODAY]: {
          walk: { value: 1, hasValue: true, updatedAt: noon(12) },
          pages: { value: 10, hasValue: true, updatedAt: noon(12) },
          screen: { value: 30, hasValue: true, updatedAt: noon(12) },
          stretch: { value: 0, hasValue: false, skipped: true, updatedAt: noon(12) },
        },
      },
    );
    const taskState = lists(
      [list(INBOX_ID, { title: 'Inbox' }), list('errands', { title: 'Errands', order: 2000 })],
      [
        task('call', { title: 'Call home', startMin: 18 * 60 }),
        task('milk', { title: 'Buy milk', sectionId: 'errands', done: true, completedAt: noon(12) }),
      ],
    );
    const text = buildDailySummary(state, taskState, fromDateKey(TODAY), TODAY);
    expect(text).toContain('Sunday, July 12, 2026');
    expect(text).toContain('Morning\n- [x] Walk');
    expect(text).toContain('Afternoon\n- [–] Stretch (skipped)');
    expect(text).toContain('Evening\n- [ ] Read (10 of 20 pages)\n- [x] Social media (30 of ≤ 60 min)\n- [ ] Call home (Inbox)');
    expect(text).toContain('Errands\n- [x] Buy milk');
  });

  it('notes an empty day cleanly and shows finished tasks on past dates', () => {
    const empty = buildDailySummary(tracker([]), lists([list(INBOX_ID, { title: 'Inbox' })]), fromDateKey(TODAY), TODAY);
    expect(empty).toBe('Sunday, July 12, 2026\n\nNothing scheduled or finished.');

    const pastState = lists(
      [list(INBOX_ID, { title: 'Inbox' })],
      [task('done-yesterday', { title: 'Sent report', done: true, completedAt: noon(11) })],
    );
    const past = buildDailySummary(tracker([]), pastState, fromDateKey('2026-07-11'), TODAY);
    expect(past).toContain('Finished tasks\n- [x] Sent report');
  });
});
