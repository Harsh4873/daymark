import { describe, expect, it } from 'vitest';
import { lists as makeLists, task } from './lists/test-lists';
import { INBOX_ID, type ListsState } from './lists/model';
import { createInitialState, type Habit, type TrackerState } from './model';
import {
  computeMomentum,
  countdownToMidnight,
  levelFromXp,
  liveCombo,
  mergeSlateCarryOver,
  readSlateMomentum,
  scoreDay,
  taskPointValue,
  type DayItem,
} from './points';
import { parseTrackerState } from './store';

/** Local noon, so the tests pass in every time zone. */
const at = (day: number, hour = 12, minute = 0) => new Date(2026, 11, day, hour, minute);
const key = (day: number) => `2026-12-${String(day).padStart(2, '0')}`;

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
    startDate: key(1),
    createdAt: at(1).toISOString(),
    updatedAt: at(1).toISOString(),
    order: 0,
    ...overrides,
  };
}

function tracker(habits: Habit[], checks: Record<string, string[]> = {}, points?: TrackerState['profile']['points']): TrackerState {
  const state = createInitialState();
  const entries: TrackerState['entries'] = {};
  for (const [dateKey, ids] of Object.entries(checks)) {
    entries[dateKey] = Object.fromEntries(ids.map((id) => [id, { value: 1, hasValue: true, updatedAt: `${dateKey}T12:00:00.000Z` }]));
  }
  return { ...state, habits, entries, profile: { ...state.profile, ...(points ? { points } : {}) } };
}

const noLists: ListsState = makeLists([]);

const item = (id: string, overrides: Partial<DayItem> = {}): DayItem => ({ id, done: false, base: 10, ...overrides });

describe('scoreDay', () => {
  it('adds points, combos, cleared parts and a perfect day', () => {
    const minute = 60_000;
    const score = scoreDay(key(5), [
      item('a', { done: true, slot: 'morning', at: 0 }),
      item('b', { done: true, slot: 'morning', at: 10 * minute }),
      item('c', { done: true, slot: 'evening', at: 60 * minute }),
    ], 80);
    // 10, then 15 for the two-in-a-row combo, then a fresh 10. Morning and evening cleared, everything done.
    expect(score.xp).toBe(10 + 15 + 10 + 30 + 30 + 100);
    expect(score).toMatchObject({ total: 3, done: 3, pct: 100, goalMet: true, perfect: true, combo: 1 });
    expect(score.partsCleared).toEqual(['morning', 'evening']);
  });

  it('meets the goal only at or above the target', () => {
    const items = [item('a', { done: true }), item('b', { done: true }), item('c', { done: true }), item('d')];
    expect(scoreDay(key(5), items, 75).goalMet).toBe(true);
    expect(scoreDay(key(5), items, 80).goalMet).toBe(false);
    expect(scoreDay(key(5), [], 80)).toMatchObject({ goalMet: false, perfect: false, xp: 0 });
  });

  it('keeps a day Slate recorded', () => {
    expect(scoreDay(key(5), [], 80, { xp: 120, goalMet: true, perfect: false })).toMatchObject({ xp: 120, goalMet: true });
  });
});

describe('computeMomentum', () => {
  it('counts a streak of days with the goal met, ending today once it is met', () => {
    const habits = [habit('water')];
    const state = tracker(habits, { [key(8)]: ['water'], [key(9)]: ['water'], [key(10)]: ['water'] });
    const momentum = computeMomentum(state, noLists, at(10, 20));
    expect(momentum.streak).toBe(3);
    expect(momentum.best).toBe(3);
    expect(momentum.statusByDay.get(key(9))).toBe('perfect');
    expect(momentum.today.goalMet).toBe(true);
  });

  it('uses a shield for a missed day and ends the streak once they run out', () => {
    const habits = [habit('water')];
    // Checked on the 2nd, missed the 3rd to the 6th, checked the 7th.
    const state = tracker(habits, { [key(2)]: ['water'], [key(7)]: ['water'] });
    const momentum = computeMomentum(state, noLists, at(8, 9));
    // The 2nd earns a shield back but three is the most. The 3rd, 4th and 5th use them. The 6th ends the streak.
    expect(momentum.statusByDay.get(key(3))).toBe('shielded');
    expect(momentum.statusByDay.get(key(5))).toBe('shielded');
    expect(momentum.statusByDay.get(key(6))).toBe('missed');
    expect(momentum.streak).toBe(1);
    expect(momentum.best).toBe(1);
    // The 7th was everything done, so a shield came back.
    expect(momentum.shields).toBe(1);
  });

  it('adds every day to the lifetime points and level', () => {
    const habits = [habit('water'), habit('read', { timeSlot: 'evening', points: 20 })];
    const state = tracker(habits, { [key(9)]: ['water', 'read'] });
    const momentum = computeMomentum(state, noLists, at(10, 9));
    // 10 + 20, not in a row (same timestamp counts as in a row: 20 * 1.5 = 30), morning + evening cleared, perfect.
    expect(momentum.scoreByDay.get(key(9))?.xp).toBe(10 + 30 + 30 + 30 + 100);
    expect(momentum.lifetimeXp).toBe(200);
    expect(momentum.level.level).toBe(2);
  });

  it('counts tasks open on Today and the ones finished on earlier days', () => {
    const lists = makeLists([{ id: INBOX_ID, title: 'Inbox', color: '#3a6ea5', order: 1, collapsed: false, createdAt: at(1).toISOString(), updatedAt: at(1).toISOString() }], [
      task('old', { done: true, completedAt: at(9).toISOString(), priority: 'high' }),
      task('open', { daypart: 'afternoon' }),
      task('put away', { done: true, completedAt: at(9).toISOString(), archivedAt: at(10).toISOString() }),
    ]);
    const momentum = computeMomentum(tracker([]), lists, at(10, 9));
    // A finished task adds its points to that day without counting toward the goal.
    expect(momentum.scoreByDay.get(key(9))).toMatchObject({ xp: 30, total: 0 });
    expect(momentum.today).toMatchObject({ total: 1, done: 0 });
  });

  it('carries Slate’s days into the streak', () => {
    const settings = { on: true, goalPct: 80, reward: '', penalty: '', earlier: { [key(8)]: { xp: 90, goalMet: true, perfect: false } } };
    const state = tracker([habit('water', { startDate: key(9) })], { [key(9)]: ['water'] }, settings);
    const momentum = computeMomentum(state, noLists, at(10, 9));
    expect(momentum.streak).toBe(2);
    expect(momentum.lifetimeXp).toBe(90 + 10 + 30 + 100);
  });
});

describe('levels and combos', () => {
  it('needs 100 points for level 2 and 50 more for each level after', () => {
    expect(levelFromXp(99).level).toBe(1);
    expect(levelFromXp(100)).toMatchObject({ level: 2, currentXp: 0, nextLevelXp: 150 });
    expect(levelFromXp(250).level).toBe(3);
  });

  it('only shows a combo for 15 minutes after the last check', () => {
    const today = scoreDay(key(5), [item('a', { done: true, at: 0 }), item('b', { done: true, at: 1000 })], 80);
    expect(liveCombo(today, 2000)).toBe(2);
    expect(liveCombo(today, 1000 + 16 * 60_000)).toBe(0);
  });

  it('values tasks the way Slate did', () => {
    expect(taskPointValue({ points: 40 })).toBe(40);
    expect(taskPointValue({ durationMin: 90 })).toBe(30);
    expect(taskPointValue({ priority: 'medium' })).toBe(15);
    expect(taskPointValue({})).toBe(10);
  });

  it('formats exact hours left today without zero minutes', () => {
    expect(countdownToMidnight(new Date(2026, 11, 10, 22, 0))).toBe('2 hr left today');
    expect(countdownToMidnight(new Date(2026, 11, 10, 22, 15))).toBe('1 hr 45 min left today');
    expect(countdownToMidnight(new Date(2026, 11, 10, 23, 30))).toBe('30 min left today');
  });
});

describe('Slate carry-over', () => {
  const saved = JSON.stringify({
    version: 1,
    dailyTargetPct: 75,
    stakeReward: 'An episode tonight',
    history: {
      [key(20)]: { done: 4, total: 5, xp: 70, pct: 80, goalMet: true, perfect: false },
      [key(21)]: { done: 0, total: 5, xp: 0, pct: 0, goalMet: false, perfect: false },
      [key(29)]: { done: 5, total: 5, xp: 150, pct: 100, goalMet: true, perfect: true },
      nonsense: { xp: 5 },
    },
  });

  it('reads Slate’s days and settings and leaves out empty ones', () => {
    const slate = readSlateMomentum(saved);
    expect(Object.keys(slate?.earlier ?? {})).toEqual([key(20), key(29)]);
    expect(slate).toMatchObject({ goalPct: 75, reward: 'An episode tonight' });
    expect(readSlateMomentum('not json')).toBeNull();
    expect(readSlateMomentum(null)).toBeNull();
  });

  it('adds days without taking any away, and leaves out today', () => {
    const slate = readSlateMomentum(saved);
    const first = mergeSlateCarryOver(undefined, slate, key(29));
    expect(first).toMatchObject({ on: true, goalPct: 75, reward: 'An episode tonight' });
    expect(Object.keys(first?.earlier ?? {})).toEqual([key(20)]);
    const kept = { ...first!, earlier: { ...first!.earlier, [key(19)]: { xp: 40, goalMet: true, perfect: false } } };
    expect(mergeSlateCarryOver(kept, slate, key(29))).toBeNull();
    const higher = mergeSlateCarryOver({ ...kept, earlier: { [key(20)]: { xp: 10, goalMet: false, perfect: false } } }, slate, key(30));
    expect(higher?.earlier).toEqual({
      [key(20)]: { xp: 70, goalMet: true, perfect: false },
      [key(29)]: { xp: 150, goalMet: true, perfect: true },
    });
  });

  it('survives a round trip through the saved tracker', () => {
    const state = tracker([], {}, { on: false, goalPct: 90, reward: 'x', penalty: 'y', earlier: { [key(20)]: { xp: 70, goalMet: true, perfect: false } } });
    expect(parseTrackerState(JSON.parse(JSON.stringify(state))).profile.points).toEqual(state.profile.points);
    const broken = { ...state, profile: { ...state.profile, points: { goalPct: 'lots', earlier: { bad: 1 } } } };
    expect(parseTrackerState(broken).profile.points).toEqual({ on: true, goalPct: 80, reward: '', penalty: '' });
  });
});
