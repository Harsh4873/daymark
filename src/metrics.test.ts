import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDays, addYears, advanceRollingYear, fromDateKey, toDateKey } from './dates';
import {
  describeHabitHeatCell,
  describeWeekDayCell,
  getDayContributionRatio,
  getDaySnapshot,
  getEntry,
  getHabitDayAttention,
  getHabitPeriodProgress,
  getHabitRecentComparison,
  getHabitStats,
  getHabitStrength,
  hasLoggedValue,
  isHabitActiveOn,
  isHabitHandledOn,
  isHabitScheduledOn,
  nextMilestone,
  reachedMilestone,
} from './metrics';
import type { Habit, HabitEntry, TrackerState } from './model';
import { applyCheckToggle, closeHabitPauses, commitDraftAmount, nextHabitOrder, parseDraftAmount, parseTrackerState } from './store';
import { csvCell } from './views/ProfileView';

const timestamp = '2026-07-01T12:00:00.000Z';

afterEach(() => vi.useRealTimers());

function habit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: 'habit-1',
    name: 'Test habit',
    category: 'Test',
    icon: 'activity',
    color: '#b8f35b',
    metric: 'count',
    target: 10,
    unit: 'reps',
    period: 'day',
    direction: 'atLeast',
    schedule: { type: 'everyday' },
    timeSlot: 'anytime',
    increment: 2,
    startDate: '2026-07-01',
    createdAt: timestamp,
    updatedAt: timestamp,
    order: 0,
    ...overrides,
  };
}

function entry(value: number, extra: Partial<HabitEntry> = {}): HabitEntry {
  return { value, updatedAt: timestamp, ...extra };
}

function tracker(testHabit: Habit, entries: TrackerState['entries'] = {}): TrackerState {
  return {
    version: 2,
    generationId: 'test-generation',
    generationUpdatedAt: timestamp,
    generationPending: false,
    profile: { displayName: 'Test User', weekStartsOn: 1, theme: 'dark', updatedAt: timestamp },
    habits: [testHabit],
    entries,
  };
}

describe('habit scheduling', () => {
  it('honors selected weekdays', () => {
    const testHabit = habit({ schedule: { type: 'selectedDays', days: [1, 3, 5] } });
    expect(isHabitScheduledOn(testHabit, fromDateKey('2026-07-06'))).toBe(true); // Monday
    expect(isHabitScheduledOn(testHabit, fromDateKey('2026-07-07'))).toBe(false); // Tuesday
    expect(isHabitScheduledOn(testHabit, fromDateKey('2026-07-08'))).toBe(true); // Wednesday
  });

  it('anchors interval schedules to the habit start date', () => {
    const testHabit = habit({ schedule: { type: 'interval', every: 2, unit: 'day' } });
    expect(isHabitScheduledOn(testHabit, fromDateKey('2026-07-01'))).toBe(true);
    expect(isHabitScheduledOn(testHabit, fromDateKey('2026-07-02'))).toBe(false);
    expect(isHabitScheduledOn(testHabit, fromDateKey('2026-07-03'))).toBe(true);
  });
});

describe('goal progress', () => {
  it('aggregates a flexible weekly check goal across the real week', () => {
    const testHabit = habit({ metric: 'check', target: 4, unit: 'sessions', period: 'week', increment: 1 });
    const state = tracker(testHabit, {
      '2026-07-06': { [testHabit.id]: entry(1) },
      '2026-07-08': { [testHabit.id]: entry(1) },
      '2026-07-10': { [testHabit.id]: entry(1) },
      '2026-07-12': { [testHabit.id]: entry(1) },
    });
    const progress = getHabitPeriodProgress(testHabit, fromDateKey('2026-07-09'), state);
    expect(progress.value).toBe(4);
    expect(progress.ratio).toBe(1);
    expect(progress.complete).toBe(true);
  });

  it('requires an explicit entry for stay-under goals', () => {
    const testHabit = habit({ metric: 'duration', target: 60, unit: 'min', direction: 'atMost' });
    const blank = tracker(testHabit);
    expect(getHabitPeriodProgress(testHabit, fromDateKey('2026-07-06'), blank).complete).toBe(false);

    const within = tracker(testHabit, { '2026-07-06': { [testHabit.id]: entry(45) } });
    expect(getHabitPeriodProgress(testHabit, fromDateKey('2026-07-06'), within).complete).toBe(true);

    const over = tracker(testHabit, { '2026-07-06': { [testHabit.id]: entry(90) } });
    expect(getHabitPeriodProgress(testHabit, fromDateKey('2026-07-06'), over).ratio).toBeCloseTo(2 / 3);
  });

  it('does not let a note-only entry complete a stay-under goal', () => {
    const testHabit = habit({ metric: 'duration', target: 60, unit: 'min', direction: 'atMost' });
    const state = tracker(testHabit, {
      '2026-07-06': { [testHabit.id]: entry(0, { hasValue: false, note: 'A note without a measurement' }) },
    });
    const progress = getHabitPeriodProgress(testHabit, fromDateKey('2026-07-06'), state);
    expect(progress.complete).toBe(false);
    expect(progress.skipped).toBe(false);
  });

  it('uses cumulative period progress for a flexible stay-under heatmap', () => {
    const testHabit = habit({ metric: 'duration', target: 60, unit: 'min', period: 'week', direction: 'atMost' });
    const state = tracker(testHabit, {
      '2026-07-06': { [testHabit.id]: entry(40) },
      '2026-07-07': { [testHabit.id]: entry(40) },
    });
    expect(getDayContributionRatio(testHabit, fromDateKey('2026-07-06'), state)).toBe(0.75);
    expect(getDayContributionRatio(testHabit, fromDateKey('2026-07-07'), state)).toBe(0.75);
    expect(getHabitPeriodProgress(testHabit, fromDateKey('2026-07-07'), state).complete).toBe(false);

    const closedState = tracker(testHabit, {
      '2026-06-29': { [testHabit.id]: entry(40) },
      '2026-07-01': { [testHabit.id]: entry(10) },
    });
    expect(getHabitPeriodProgress(testHabit, fromDateKey('2026-07-01'), closedState).complete).toBe(true);
  });

  it('normalizes flexible-goal heatmap activity by the quick increment', () => {
    const testHabit = habit({ target: 100, period: 'week', increment: 20 });
    const state = tracker(testHabit, { '2026-07-06': { [testHabit.id]: entry(10) } });
    expect(getDayContributionRatio(testHabit, fromDateKey('2026-07-06'), state)).toBe(0.5);
  });

  it('does not treat a flexible weekly rest day as a failed daily obligation', () => {
    const daily = habit({ id: 'daily', target: 10 });
    const flexible = habit({ id: 'flexible', target: 4, period: 'week', metric: 'check', unit: 'sessions', increment: 1 });
    const state: TrackerState = {
      ...tracker(daily),
      habits: [daily, flexible],
      entries: { '2026-07-06': { daily: entry(10) } },
    };
    expect(getDaySnapshot(state, fromDateKey('2026-07-06')).score).toBe(1);
    expect(getDaySnapshot(state, fromDateKey('2026-07-06')).scheduled).toBe(1);
  });

  it('excludes intentional skips from the daily denominator', () => {
    const first = habit({ id: 'first' });
    const second = habit({ id: 'second' });
    const state: TrackerState = {
      ...tracker(first),
      habits: [first, second],
      entries: {
        '2026-07-06': {
          first: entry(10),
          second: entry(0, { skipped: true }),
        },
      },
    };
    expect(getDaySnapshot(state, fromDateKey('2026-07-06')).score).toBe(1);
    expect(getDaySnapshot(state, fromDateKey('2026-07-06')).scheduled).toBe(1);
    expect(getDaySnapshot(state, fromDateKey('2026-07-06')).skipped).toBe(1);
  });

  it('finishes a monthly check goal of 31 in a 28-day month', () => {
    const testHabit = habit({
      metric: 'check',
      target: 31,
      unit: 'times',
      period: 'month',
      increment: 1,
      startDate: '2026-02-01',
    });
    const entries: TrackerState['entries'] = {};
    for (let day = 1; day <= 27; day += 1) {
      entries[`2026-02-${String(day).padStart(2, '0')}`] = { [testHabit.id]: entry(1) };
    }
    const short = getHabitPeriodProgress(testHabit, fromDateKey('2026-02-15'), tracker(testHabit, entries));
    expect(short.target).toBe(28);
    expect(short.complete).toBe(false);

    entries['2026-02-28'] = { [testHabit.id]: entry(1) };
    const done = getHabitPeriodProgress(testHabit, fromDateKey('2026-02-20'), tracker(testHabit, entries));
    expect(done.value).toBe(28);
    expect(done.ratio).toBe(1);
    expect(done.complete).toBe(true);

    const july = habit({
      metric: 'check',
      target: 31,
      unit: 'times',
      period: 'month',
      increment: 1,
      startDate: '2026-07-01',
    });
    const julyProgress = getHabitPeriodProgress(july, fromDateKey('2026-07-15'), tracker(july, {
      '2026-07-01': { [july.id]: entry(1) },
    }));
    expect(julyProgress.target).toBe(31);
    expect(julyProgress.complete).toBe(false);

    const late = habit({
      metric: 'check',
      target: 31,
      unit: 'times',
      period: 'month',
      increment: 1,
      startDate: '2026-02-15',
    });
    expect(getHabitPeriodProgress(late, fromDateKey('2026-02-20'), tracker(late)).target).toBe(14);
  });

  it('keeps a logged amount when skipping a day inside a flexible week', () => {
    const testHabit = habit({ target: 30, period: 'week', increment: 10 });
    const state = tracker(testHabit, {
      '2026-07-06': { [testHabit.id]: entry(30, { skipped: true }) },
    });
    const progress = getHabitPeriodProgress(testHabit, fromDateKey('2026-07-08'), state);
    expect(progress.skipped).toBe(false);
    expect(progress.value).toBe(30);
    expect(progress.complete).toBe(true);

    const daily = habit({ target: 10 });
    const skippedDay = tracker(daily, {
      '2026-07-06': { [daily.id]: entry(10, { skipped: true }) },
    });
    const dailyProgress = getHabitPeriodProgress(daily, fromDateKey('2026-07-06'), skippedDay);
    expect(dailyProgress.value).toBe(0);
    expect(dailyProgress.skipped).toBe(true);
  });

  it('does not let one day-level skip waive a flexible weekly goal', () => {
    const testHabit = habit({ metric: 'check', target: 2, unit: 'sessions', period: 'week', increment: 1 });
    const state = tracker(testHabit, {
      '2026-07-06': { [testHabit.id]: entry(0, { hasValue: false, skipped: true }) },
    });
    const progress = getHabitPeriodProgress(testHabit, fromDateKey('2026-07-08'), state);
    expect(progress.skipped).toBe(false);
    expect(progress.complete).toBe(false);
  });
});

describe('what is left today', () => {
  it('keeps the day ring and the remaining count on the same question', () => {
    const daily = habit({ id: 'daily', target: 10 });
    const flexible = habit({ id: 'flexible', target: 4, period: 'week', metric: 'check', unit: 'sessions', increment: 1 });
    const state: TrackerState = {
      ...tracker(daily),
      habits: [daily, flexible],
      entries: { '2026-07-06': { daily: entry(10) } },
    };
    const day = fromDateKey('2026-07-06');
    expect(getDaySnapshot(state, day).score).toBe(1);
    expect(getHabitDayAttention(flexible, day, state)).toBe('optional');
    expect(isHabitHandledOn(daily, day, state)).toBe(true);
    expect(isHabitHandledOn(flexible, day, state)).toBe(true);
  });

  it('settles a flexible check for today once it is logged', () => {
    const flexible = habit({ period: 'week', metric: 'check', target: 3, unit: 'sessions', increment: 1 });
    const state = tracker(flexible, { '2026-07-08': { [flexible.id]: entry(1) } });
    const day = fromDateKey('2026-07-08');
    expect(getHabitPeriodProgress(flexible, day, state).complete).toBe(false);
    expect(getHabitDayAttention(flexible, day, state)).toBe('satisfied');
    expect(isHabitHandledOn(flexible, day, state)).toBe(true);
    expect(getDaySnapshot(state, day).score).toBe(1);
    expect(getHabitDayAttention(flexible, fromDateKey('2026-07-09'), state)).toBe('optional');
  });

  it('settles today once a flexible count has a full step logged', () => {
    const flexible = habit({ period: 'week', target: 30, unit: 'min', increment: 10 });
    const partial = tracker(flexible, { '2026-07-08': { [flexible.id]: entry(5) } });
    const day = fromDateKey('2026-07-08');
    expect(getDayContributionRatio(flexible, day, partial)).toBe(0.5);
    expect(getHabitDayAttention(flexible, day, partial)).toBe('open');
    expect(isHabitHandledOn(flexible, day, partial)).toBe(false);

    const stepped = tracker(flexible, { '2026-07-08': { [flexible.id]: entry(10) } });
    expect(getHabitPeriodProgress(flexible, day, stepped).complete).toBe(false);
    expect(getHabitDayAttention(flexible, day, stepped)).toBe('satisfied');
    expect(isHabitHandledOn(flexible, day, stepped)).toBe(true);
    expect(getDaySnapshot(stepped, day).score).toBe(1);
  });

  it('settles an open stay-under period for today without awarding the streak yet', () => {
    vi.useFakeTimers();
    vi.setSystemTime(fromDateKey('2026-07-08'));
    const testHabit = habit({ metric: 'duration', target: 60, unit: 'min', period: 'week', direction: 'atMost' });
    const within = tracker(testHabit, { '2026-07-06': { [testHabit.id]: entry(40) } });
    const day = fromDateKey('2026-07-08');
    expect(getHabitPeriodProgress(testHabit, day, within).complete).toBe(false);
    expect(getHabitDayAttention(testHabit, day, within)).toBe('satisfied');
    expect(isHabitHandledOn(testHabit, day, within)).toBe(true);

    const withinSnapshot = getDaySnapshot(within, day);
    expect(withinSnapshot.scheduled).toBe(0);

    const over = tracker(testHabit, {
      '2026-07-06': { [testHabit.id]: entry(40) },
      '2026-07-07': { [testHabit.id]: entry(40) },
    });
    expect(getHabitDayAttention(testHabit, day, over)).toBe('open');
    const overSnapshot = getDaySnapshot(over, day);
    expect(overSnapshot.scheduled).toBe(1);
    expect(overSnapshot.score).toBeCloseTo(60 / 80);
  });

  it('paints rest days and skips as neither misses nor completions', () => {
    const weekday = habit({ schedule: { type: 'selectedDays', days: [1, 2, 3, 4, 5] } });
    expect(describeHabitHeatCell(weekday, fromDateKey('2026-07-11'), tracker(weekday))).toEqual({
      ratio: null,
      off: true,
      skipped: false,
    });

    const daily = habit();
    const skipped = tracker(daily, { '2026-07-06': { [daily.id]: entry(0, { skipped: true }) } });
    expect(describeHabitHeatCell(daily, fromDateKey('2026-07-06'), skipped)).toEqual({
      ratio: null,
      off: false,
      skipped: true,
    });

    const missed = tracker(daily);
    expect(describeHabitHeatCell(daily, fromDateKey('2026-07-06'), missed).ratio).toBe(0);
  });
});

describe('period-aware streaks', () => {
  it('ignores unscheduled weekend days for a weekday habit', () => {
    vi.useFakeTimers();
    vi.setSystemTime(fromDateKey('2026-07-13'));
    const testHabit = habit({ target: 1, schedule: { type: 'selectedDays', days: [1, 2, 3, 4, 5] }, startDate: '2026-07-06' });
    const state = tracker(testHabit, {
      '2026-07-06': { [testHabit.id]: entry(1) },
      '2026-07-07': { [testHabit.id]: entry(1) },
      '2026-07-08': { [testHabit.id]: entry(1) },
      '2026-07-09': { [testHabit.id]: entry(1) },
      '2026-07-10': { [testHabit.id]: entry(1) },
    });
    const stats = getHabitStats(testHabit, state, fromDateKey('2026-07-13'));
    expect(stats.currentStreak).toBe(5);
    expect(stats.bestStreak).toBe(5);
  });

  it('counts weekly goals as weekly streaks and leaves an open week unpenalized', () => {
    vi.useFakeTimers();
    vi.setSystemTime(fromDateKey('2026-07-13'));
    const testHabit = habit({ metric: 'check', target: 2, unit: 'sessions', period: 'week', increment: 1, startDate: '2026-06-29' });
    const state = tracker(testHabit, {
      '2026-06-29': { [testHabit.id]: entry(1) },
      '2026-07-01': { [testHabit.id]: entry(1) },
      '2026-07-06': { [testHabit.id]: entry(1) },
      '2026-07-09': { [testHabit.id]: entry(1) },
    });
    const stats = getHabitStats(testHabit, state, fromDateKey('2026-07-13'));
    expect(stats.currentStreak).toBe(2);
    expect(stats.bestStreak).toBe(2);
  });

  it('does not give a closed historical period the current-period grace', () => {
    const testHabit = habit({ target: 1, startDate: '2026-07-01' });
    const state = tracker(testHabit, {
      '2026-07-01': { [testHabit.id]: entry(1) },
      '2026-07-02': { [testHabit.id]: entry(1) },
    });
    expect(getHabitStats(testHabit, state, fromDateKey('2026-07-03')).currentStreak).toBe(0);
  });

  it('lets a mid-week create collect activity without later counting as a miss', () => {
    vi.useFakeTimers();
    vi.setSystemTime(fromDateKey('2026-07-13'));
    // Week of Jun 29–Jul 5 is shortened; next full week is complete.
    const testHabit = habit({
      metric: 'check',
      target: 2,
      unit: 'sessions',
      period: 'week',
      increment: 1,
      startDate: '2026-07-01',
    });
    const state = tracker(testHabit, {
      '2026-07-01': { [testHabit.id]: entry(1) },
      '2026-07-03': { [testHabit.id]: entry(1) },
      '2026-07-06': { [testHabit.id]: entry(1) },
      '2026-07-09': { [testHabit.id]: entry(1) },
    });

    const ramp = getHabitPeriodProgress(testHabit, fromDateKey('2026-07-02'), state);
    expect(ramp.value).toBe(2);
    expect(ramp.complete).toBe(true);
    expect(ramp.eligible).toBe(false);

    const stats = getHabitStats(testHabit, state, fromDateKey('2026-07-13'));
    expect(stats.currentStreak).toBe(1);
    expect(stats.bestStreak).toBe(1);
    expect(stats.periods).toBe(1);
  });

  it('lets a mid-month pause keep logged activity without turning the month into a miss', () => {
    vi.useFakeTimers();
    vi.setSystemTime(fromDateKey('2026-07-05'));
    const testHabit = habit({
      metric: 'check',
      target: 3,
      unit: 'sessions',
      period: 'month',
      increment: 1,
      startDate: '2026-05-01',
      pauses: [{ start: '2026-06-10', end: '2026-06-20' }],
    });
    const state = tracker(testHabit, {
      '2026-05-04': { [testHabit.id]: entry(1) },
      '2026-05-12': { [testHabit.id]: entry(1) },
      '2026-05-20': { [testHabit.id]: entry(1) },
      '2026-06-02': { [testHabit.id]: entry(1) },
      '2026-06-22': { [testHabit.id]: entry(1) },
    });

    const pausedMonth = getHabitPeriodProgress(testHabit, fromDateKey('2026-06-15'), state);
    expect(pausedMonth.value).toBe(2);
    expect(pausedMonth.eligible).toBe(false);
    expect(pausedMonth.complete).toBe(false);

    const stats = getHabitStats(testHabit, state, fromDateKey('2026-07-05'));
    // May counted; June was shortened by the pause so it never became a miss;
    // the open July period is ignored until it closes.
    expect(stats.currentStreak).toBe(1);
    expect(stats.bestStreak).toBe(1);
    expect(stats.periods).toBe(1);
  });
});

describe('milestones and habit strength', () => {
  it('maps streaks to the highest reached milestone', () => {
    expect(reachedMilestone(0)).toBe(0);
    expect(reachedMilestone(6)).toBe(0);
    expect(reachedMilestone(7)).toBe(7);
    expect(reachedMilestone(29)).toBe(14);
    expect(reachedMilestone(400)).toBe(365);
    expect(nextMilestone(0)).toBe(7);
    expect(nextMilestone(7)).toBe(14);
    expect(nextMilestone(365)).toBe(null);
  });

  it('grows strength with completions and decays it gradually on misses', () => {
    const testHabit = habit({ target: 1, startDate: '2026-06-01' });
    const entries: TrackerState['entries'] = {};
    for (let index = 0; index < 20; index += 1) {
      const key = toDateKey(addDays(fromDateKey('2026-06-01'), index));
      entries[key] = { [testHabit.id]: entry(1) };
    }
    const state = tracker(testHabit, entries);

    const strong = getHabitStrength(testHabit, state, fromDateKey('2026-06-20'));
    expect(strong).toBeGreaterThan(0.6);

    // Four full misses afterward soften the score instead of resetting it.
    const decayed = getHabitStrength(testHabit, state, fromDateKey('2026-06-25'));
    expect(decayed).toBeLessThan(strong);
    expect(decayed).toBeGreaterThan(strong * 0.5);
  });
});

describe('pause history and imports', () => {
  it('excludes a pause but resumes on its exclusive end date', () => {
    const testHabit = habit({ pauses: [{ start: '2026-07-05', end: '2026-07-08' }] });
    expect(isHabitActiveOn(testHabit, fromDateKey('2026-07-04'))).toBe(true);
    expect(isHabitActiveOn(testHabit, fromDateKey('2026-07-05'))).toBe(false);
    expect(isHabitActiveOn(testHabit, fromDateKey('2026-07-07'))).toBe(false);
    expect(isHabitActiveOn(testHabit, fromDateKey('2026-07-08'))).toBe(true);
  });

  it('does not paint an untouched stay-under day as done', () => {
    vi.useFakeTimers();
    vi.setSystemTime(fromDateKey('2026-07-08'));
    const testHabit = habit({ metric: 'duration', target: 60, unit: 'min', period: 'week', direction: 'atMost' });
    const state = tracker(testHabit, {
      '2026-07-06': { [testHabit.id]: entry(40) },
    });
    const monday = describeWeekDayCell(testHabit, fromDateKey('2026-07-06'), state);
    const tuesday = describeWeekDayCell(testHabit, fromDateKey('2026-07-07'), state);
    expect(getDayContributionRatio(testHabit, fromDateKey('2026-07-06'), state)).toBe(1);
    expect(getDayContributionRatio(testHabit, fromDateKey('2026-07-07'), state)).toBe(0);
    expect(monday.done).toBe(false);
    expect(monday.label).toContain('within the week limit');
    expect(monday.label).not.toContain('100 percent');
    expect(tuesday.done).toBe(false);
    expect(tuesday.label).toContain('no entry');
    expect(describeHabitHeatCell(testHabit, fromDateKey('2026-07-07'), state).ratio).toBe(0);
  });

  it('rejects malformed habit schedules before replacing local data', () => {
    const testHabit = habit();
    const malformed: unknown = {
      ...tracker(testHabit),
      habits: [{ ...testHabit, schedule: { type: 'selectedDays', days: [] } }],
    };
    expect(() => parseTrackerState(malformed)).toThrow(/selected days/i);
  });

  it('reads back a habit set to the afternoon', () => {
    const saved: unknown = JSON.parse(JSON.stringify(tracker(habit({ timeSlot: 'afternoon' }))));
    expect(parseTrackerState(saved).habits[0].timeSlot).toBe('afternoon');
  });
});

describe('undoing a check', () => {
  it('clears the logged value instead of storing a zero check-in', () => {
    const cleared = applyCheckToggle({ value: 1, hasValue: true, note: 'kept', updatedAt: timestamp }, timestamp);
    expect(cleared).toMatchObject({ value: 0, hasValue: false, note: 'kept' });
    expect(hasLoggedValue(cleared)).toBe(false);

    const checked = applyCheckToggle(cleared, timestamp);
    expect(checked).toMatchObject({ value: 1, hasValue: true, note: 'kept' });
    expect(hasLoggedValue(checked)).toBe(true);

    const testHabit = habit({ metric: 'check', target: 1, unit: 'times', increment: 1 });
    const state = tracker(testHabit, {
      '2026-07-06': { [testHabit.id]: cleared },
    });
    const day = fromDateKey('2026-07-06');
    expect(hasLoggedValue(getEntry(state, testHabit.id, day))).toBe(false);
    expect(getDaySnapshot(state, day).logged).toBe(0);
    expect(getHabitDayAttention(testHabit, day, state)).toBe('open');
  });

  it('still treats an explicit zero on a measured habit as logged', () => {
    expect(hasLoggedValue(entry(0, { hasValue: true }))).toBe(true);
    const testHabit = habit();
    const state = tracker(testHabit, {
      '2026-07-06': { [testHabit.id]: entry(0, { hasValue: true }) },
    });
    expect(getDaySnapshot(state, fromDateKey('2026-07-06')).logged).toBe(1);
  });
});

describe('amount drafts', () => {
  it('keeps a partial decimal out of the stored value', () => {
    expect(parseDraftAmount('7.')).toBeNull();
    expect(parseDraftAmount('')).toBeNull();
    expect(parseDraftAmount('.')).toBeNull();
    expect(parseDraftAmount('7.5')).toBe(7.5);
    expect(parseDraftAmount('.5')).toBe(0.5);
    expect(parseDraftAmount('0')).toBe(0);
  });

  it('does not store an unchanged focus blur or a placeholder zero', () => {
    expect(commitDraftAmount('0', '0', null)).toBeNull();
    expect(commitDraftAmount('30', '30', 30)).toBeNull();
    expect(commitDraftAmount('30.', '30', 30, true)).toBeNull();
    expect(commitDraftAmount('30.0', '30', 30)).toBeNull();
    expect(commitDraftAmount('', '10', 10, true)).toBeNull();
    expect(commitDraftAmount('7.', '0', null)).toBeNull();
    expect(commitDraftAmount('7.', '0', null, true)).toBe(7);
    expect(commitDraftAmount('7.5', '0', null)).toBe(7.5);
    expect(commitDraftAmount('0', '5', 5)).toBe(0);
  });
});

describe('rolling year step', () => {
  it('stops on the live week instead of stepping into the future', () => {
    expect(advanceRollingYear(fromDateKey('2025-12-30'), fromDateKey('2026-01-02'), 1)).toBeNull();
    expect(toDateKey(advanceRollingYear(fromDateKey('2025-07-01'), fromDateKey('2026-01-02'), 1)!)).toBe('2026-01-02');
    expect(toDateKey(advanceRollingYear(fromDateKey('2024-01-15'), fromDateKey('2026-03-15'), 1)!)).toBe('2025-01-15');
  });
});

describe('csv cells', () => {
  it('neutralizes formula prefixes', () => {
    expect(csvCell('=1+1')).toBe(`"'=1+1"`);
    expect(csvCell('+1')).toBe(`"'+1"`);
    expect(csvCell('-rest')).toBe(`"'-rest"`);
    expect(csvCell('@cmd')).toBe(`"'@cmd"`);
    expect(csvCell('ok "note"')).toBe(`"ok ""note"""`);
  });
});

describe('date, order, pause and trend edge cases', () => {
  it('clamps leap-day years to Feb 28 instead of rolling into March', () => {
    expect(toDateKey(addYears(fromDateKey('2028-02-29'), -1))).toBe('2027-02-28');
    expect(toDateKey(addYears(fromDateKey('2028-02-29'), 1))).toBe('2029-02-28');
    expect(toDateKey(addYears(fromDateKey('2028-02-29'), 4))).toBe('2032-02-29');
  });

  it('keeps pause end dates valid when a clock steps backward', () => {
    expect(closeHabitPauses([{ start: '2026-07-10' }], '2026-07-10', '2026-07-09')).toEqual([
      { start: '2026-07-10', end: '2026-07-10' },
    ]);
    expect(closeHabitPauses(undefined, '2026-07-10', '2026-07-09')).toEqual([
      { start: '2026-07-10', end: '2026-07-10' },
    ]);
    expect(closeHabitPauses([{ start: '2026-07-10' }], '2026-07-10', '2026-07-12')).toEqual([
      { start: '2026-07-10', end: '2026-07-12' },
    ]);
  });

  it('assigns new habit orders after the highest existing order', () => {
    expect(nextHabitOrder([])).toBe(0);
    expect(nextHabitOrder([{ order: 0 }, { order: 5 }])).toBe(6);
  });

  it('compares the trailing 30 days against the preceding 30 days', () => {
    vi.useFakeTimers();
    const end = fromDateKey('2026-07-30');
    vi.setSystemTime(end);
    const start = fromDateKey('2026-06-01');
    const testHabit = habit({ metric: 'check', target: 1, unit: 'times', increment: 1, startDate: toDateKey(start) });
    const entries: TrackerState['entries'] = {};
    // 15 days done in prior window (Jun 1..Jun 30), 24 days done in current window (Jul 1..Jul 30).
    for (let index = 0; index < 15; index += 1) {
      entries[toDateKey(addDays(start, index))] = { [testHabit.id]: entry(1) };
    }
    for (let index = 0; index < 24; index += 1) {
      entries[toDateKey(addDays(fromDateKey('2026-07-01'), index))] = { [testHabit.id]: entry(1) };
    }
    const comparison = getHabitRecentComparison(testHabit, tracker(testHabit, entries), end, 30);
    // Today (Jul 30) is still open with no entry, so it is excluded from resolved periods.
    expect(comparison.currentMet).toBe(24);
    expect(comparison.currentPeriods).toBe(29);
    expect(comparison.previousPeriods).toBe(30);
    expect(comparison.deltaPoints).toBe(Math.round((24 / 29 - 15 / 30) * 100));
  });
});
