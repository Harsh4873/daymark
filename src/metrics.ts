import {
  addDays,
  addMonths,
  daysBetween,
  differenceInCalendarDays,
  endOfMonth,
  endOfWeek,
  fromDateKey,
  minDate,
  startOfMonth,
  startOfWeek,
  toDateKey,
} from './dates';
import type { GoalPeriod, Habit, HabitEntry, TrackerState } from './model';

export interface PeriodProgress {
  value: number;
  target: number;
  ratio: number;
  complete: boolean;
  hasEntry: boolean;
  skipped: boolean;
  eligible: boolean;
  start: Date;
  end: Date;
}

export interface DaySnapshot {
  score: number;
  completed: number;
  scheduled: number;
  skipped: number;
  logged: number;
}

export interface HabitStats {
  currentStreak: number;
  bestStreak: number;
  consistency: number;
  total: number;
  periods: number;
}

export function clamp(value: number, minimum = 0, maximum = 1) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function getEntry(state: TrackerState, habitId: string, date: Date | string) {
  const key = typeof date === 'string' ? date : toDateKey(date);
  return state.entries[key]?.[habitId];
}

export function hasLoggedValue(entry?: HabitEntry) {
  return Boolean(entry && !entry.skipped && entry.hasValue !== false && Number.isFinite(entry.value));
}

/** A day row worth listing: a real log, a skip, or a note. An undone check is none of these. */
export function hasVisibleEntry(entry?: HabitEntry) {
  if (!entry) return false;
  if (entry.skipped || Boolean(entry.note?.trim())) return true;
  return hasLoggedValue(entry);
}

export function isHabitActiveOn(habit: Habit, date: Date) {
  const key = toDateKey(date);
  if (key < habit.startDate) return false;
  // Pause end dates are exclusive, so restoring a habit makes it available that day.
  if (habit.pauses?.some((pause) => key >= pause.start && (!pause.end || key < pause.end))) return false;
  // Legacy v1 records may have archivedAt without a pause range.
  if (habit.archivedAt && !habit.pauses?.length) return key < habit.archivedAt.slice(0, 10);
  return true;
}

export function isHabitScheduledOn(habit: Habit, date: Date) {
  if (!isHabitActiveOn(habit, date)) return false;
  if (habit.period !== 'day') return true;

  if (habit.schedule.type === 'everyday') return true;
  if (habit.schedule.type === 'selectedDays') {
    return habit.schedule.days.includes(date.getDay());
  }

  const start = fromDateKey(habit.startDate);
  const elapsed = differenceInCalendarDays(date, start);
  if (elapsed < 0) return false;
  const intervalDays = Math.max(1, habit.schedule.every) * (habit.schedule.unit === 'week' ? 7 : 1);
  return elapsed % intervalDays === 0;
}

export function getPeriodBounds(period: GoalPeriod, date: Date, weekStartsOn: 0 | 1) {
  if (period === 'week') {
    return { start: startOfWeek(date, weekStartsOn), end: endOfWeek(date, weekStartsOn) };
  }

  if (period === 'month') {
    return { start: startOfMonth(date), end: endOfMonth(date) };
  }

  return { start: date, end: date };
}

export function getHabitPeriodProgress(
  habit: Habit,
  anchor: Date,
  state: TrackerState,
): PeriodProgress {
  const { start, end } = getPeriodBounds(habit.period, anchor, state.profile.weekStartsOn);
  const periodDays = daysBetween(start, end);
  const eligible = habit.period === 'day'
    ? isHabitActiveOn(habit, anchor)
    : periodDays.every((date) => isHabitActiveOn(habit, date));
  const entries = periodDays
    .filter((date) => isHabitActiveOn(habit, date))
    .map((date) => getEntry(state, habit.id, date))
    .filter((entry): entry is HabitEntry => Boolean(entry));
  // A daily skip drops that day from the total. A weekly or monthly skip does
  // not waive the period, so a logged amount on that day still counts.
  const usable = entries.filter((entry) => entry.hasValue !== false && !(habit.period === 'day' && entry.skipped));
  const value = usable.reduce((sum, entry) => sum + Math.max(0, entry.value || 0), 0);
  const hasEntry = usable.length > 0;
  const skipped = habit.period === 'day' && entries.some((entry) => entry.skipped) && usable.length === 0;
  // A check can be logged once per active day. Cap the period target at the
  // days this habit can actually occur, so "31" still finishes in a short
  // month or a period that starts halfway through.
  const reachableDays = periodDays.filter((date) => isHabitScheduledOn(habit, date)).length;
  const target = habit.metric === 'check' && habit.period !== 'day'
    ? Math.min(habit.target, Math.max(1, reachableDays))
    : habit.target;
  const ratio = habit.direction === 'atMost'
    ? hasEntry
      ? value <= target
        ? 1
        : clamp(target / Math.max(value, 1))
      : 0
    : clamp(value / Math.max(target, 0.0001));
  const complete = habit.direction === 'atMost'
    ? hasEntry
      && value <= target
      && (habit.period === 'day' || toDateKey(end) < toDateKey(new Date()))
    : value >= target;

  return {
    value,
    target,
    ratio,
    complete,
    hasEntry,
    skipped,
    eligible,
    start,
    end,
  };
}

/**
 * What today asks of a habit. Streak completion stays on `getHabitPeriodProgress`:
 * an open stay-under week is not a finished streak, but it is also not "still due"
 * once the running total is already within the cap. Unlogged flexible goals stay
 * off today's remainder. Logging today's check, or a full quick-add, settles
 * the day even when the week or month is still short.
 */
export type HabitDayAttention = 'unscheduled' | 'open' | 'satisfied' | 'optional';

export function getHabitDayAttention(habit: Habit, date: Date, state: TrackerState): HabitDayAttention {
  if (!isHabitScheduledOn(habit, date)) return 'unscheduled';
  const entry = getEntry(state, habit.id, date);
  if (entry?.skipped) return 'satisfied';
  if (habit.metric === 'check' && habit.period === 'day') {
    return entry && entry.hasValue !== false && entry.value > 0 ? 'satisfied' : 'open';
  }

  const progress = getHabitPeriodProgress(habit, date, state);
  if (progress.complete || progress.skipped) return 'satisfied';
  if (habit.direction === 'atMost' && progress.hasEntry && progress.value <= progress.target) return 'satisfied';
  if (habit.direction === 'atMost' && progress.hasEntry && progress.value > progress.target) return 'open';
  if (habit.period !== 'day' && !hasLoggedValue(entry)) return 'optional';
  if (habit.period !== 'day' && habit.metric === 'check' && (entry?.value ?? 0) > 0) return 'satisfied';
  // One full quick-add settles today. The period can still be short; the row
  // stays available, but it must not read as both 100% and "left".
  if (habit.period !== 'day' && (getDayContributionRatio(habit, date, state) ?? 0) >= 1) return 'satisfied';
  return 'open';
}

/** True when nothing more is asked of this habit today: done, skipped, within a stay-under cap, or not a daily obligation. */
export function isHabitHandledOn(habit: Habit, date: Date, state: TrackerState) {
  return getHabitDayAttention(habit, date, state) !== 'open';
}

export interface HabitHeatMark {
  ratio: number | null;
  off: boolean;
  skipped: boolean;
}

/** Off-schedule days and skips are not misses. `ratio` is null for both so a heatmap can paint them apart from a zero. */
export function describeHabitHeatCell(habit: Habit, date: Date, state: TrackerState): HabitHeatMark {
  if (!isHabitScheduledOn(habit, date)) return { ratio: null, off: true, skipped: false };
  const entry = getEntry(state, habit.id, date);
  if (entry?.skipped) return { ratio: null, off: false, skipped: true };
  return {
    ratio: getDayContributionRatio(habit, date, state) ?? 0,
    off: false,
    skipped: false,
  };
}

export interface WeekDayMark {
  ratio: number | null;
  done: boolean;
  skipped: boolean;
  label: string;
}

/**
 * Week-grid mark for one habit on one day. A non-daily stay-under goal shares
 * one period ratio, so a check is reserved for a day that logged toward a
 * finished period. Untouched days are not "100 percent".
 */
export function describeWeekDayCell(habit: Habit, day: Date, state: TrackerState): WeekDayMark {
  const ratio = getDayContributionRatio(habit, day, state);
  const entry = getEntry(state, habit.id, day);
  const when = day.toLocaleDateString('en-US');
  if (ratio === null && !entry?.skipped) {
    return { ratio, done: false, skipped: false, label: `${habit.name} is off schedule on ${when}` };
  }
  if (entry?.skipped) {
    return { ratio, done: false, skipped: true, label: `${habit.name} was skipped on ${when}` };
  }
  if (habit.direction === 'atMost' && habit.period !== 'day') {
    const progress = getHabitPeriodProgress(habit, day, state);
    const logged = Boolean(entry && entry.hasValue !== false);
    const within = progress.value <= progress.target;
    return {
      ratio,
      done: progress.complete && logged,
      skipped: false,
      label: logged
        ? `${habit.name} on ${when}, ${within ? 'within' : 'over'} the ${habit.period} limit`
        : `${habit.name} has no entry on ${when}`,
    };
  }
  return {
    ratio,
    done: Boolean(ratio && ratio >= 1),
    skipped: false,
    label: `${habit.name}, ${Math.round((ratio ?? 0) * 100)} percent on ${when}`,
  };
}

export function getDayContributionRatio(habit: Habit, date: Date, state: TrackerState) {
  if (!isHabitScheduledOn(habit, date)) return null;
  const entry = getEntry(state, habit.id, date);
  if (entry?.skipped) return null;
  if (!entry || entry.hasValue === false) return 0;

  if (habit.direction === 'atMost') {
    if (habit.period !== 'day') return getHabitPeriodProgress(habit, date, state).ratio;
    return entry.value <= habit.target ? 1 : clamp(habit.target / Math.max(entry.value, 1));
  }

  if (habit.period === 'day') {
    return clamp(entry.value / Math.max(habit.target, 0.0001));
  }

  if (habit.metric === 'check') return entry.value > 0 ? 1 : 0;
  return clamp(entry.value / Math.max(habit.increment, 0.0001));
}

export function getDaySnapshot(state: TrackerState, date: Date, habits = state.habits): DaySnapshot {
  const eligible = habits.filter((habit) => {
    if (!isHabitScheduledOn(habit, date)) return false;
    // Flexible weekly/monthly goals are opportunities, not seven daily obligations.
    // They enter a day's score only when the user records activity on that day,
    // or when a stay-under period is already over its cap.
    const entry = getEntry(state, habit.id, date);
    if (habit.period === 'day' || entry?.skipped || hasLoggedValue(entry)) return true;
    if (habit.direction !== 'atMost') return false;
    const progress = getHabitPeriodProgress(habit, date, state);
    return progress.hasEntry && progress.value > progress.target;
  });
  let completed = 0;
  let skipped = 0;
  let logged = 0;
  let ratioTotal = 0;
  let denominator = 0;

  eligible.forEach((habit) => {
    const entry = getEntry(state, habit.id, date);
    if (entry?.skipped) {
      skipped += 1;
      return;
    }

    denominator += 1;
    const ratio = habit.direction === 'atMost' && habit.period !== 'day'
      ? getHabitPeriodProgress(habit, date, state).ratio
      : getDayContributionRatio(habit, date, state) ?? 0;
    ratioTotal += ratio;
    if (hasLoggedValue(entry)) logged += 1;

    const progress = getHabitPeriodProgress(habit, date, state);
    if (progress.complete) completed += 1;
  });

  return {
    score: denominator ? ratioTotal / denominator : 0,
    completed,
    scheduled: denominator,
    skipped,
    logged,
  };
}

function getHabitCheckpoints(habit: Habit, state: TrackerState, endDate = new Date()) {
  const start = fromDateKey(habit.startDate);
  const today = minDate(endDate, new Date());

  if (habit.period === 'day') {
    return daysBetween(start, today).filter((date) => isHabitScheduledOn(habit, date));
  }

  if (habit.period === 'week') {
    const first = startOfWeek(start, state.profile.weekStartsOn);
    const last = startOfWeek(today, state.profile.weekStartsOn);
    const checkpoints: Date[] = [];
    for (let cursor = first; toDateKey(cursor) <= toDateKey(last); cursor = addDays(cursor, 7)) {
      if (daysBetween(cursor, addDays(cursor, 6)).every((day) => isHabitActiveOn(habit, day))) {
        checkpoints.push(cursor);
      }
    }
    return checkpoints;
  }

  const first = startOfMonth(start);
  const last = startOfMonth(today);
  const checkpoints: Date[] = [];
  for (let cursor = first; toDateKey(cursor) <= toDateKey(last); cursor = addMonths(cursor, 1)) {
    if (daysBetween(cursor, endOfMonth(cursor)).every((day) => isHabitActiveOn(habit, day))) {
      checkpoints.push(cursor);
    }
  }
  return checkpoints;
}

export function getHabitStats(habit: Habit, state: TrackerState, endDate = new Date()): HabitStats {
  const checkpoints = getHabitCheckpoints(habit, state, endDate);
  const outcomes = checkpoints.map((date) => getHabitPeriodProgress(habit, date, state));
  const currentIndex = outcomes.length - 1;
  const actualPeriod = getPeriodBounds(habit.period, new Date(), state.profile.weekStartsOn);
  const latestCheckpoint = checkpoints[currentIndex];
  const latestPeriodIsOpen = Boolean(
    latestCheckpoint
    && isHabitActiveOn(habit, new Date())
    && toDateKey(latestCheckpoint) === toDateKey(actualPeriod.start),
  );
  let currentStreak = 0;
  let bestStreak = 0;
  let running = 0;

  outcomes.forEach((outcome) => {
    if (outcome.skipped) return;
    if (outcome.complete) {
      running += 1;
      bestStreak = Math.max(bestStreak, running);
    } else {
      running = 0;
    }
  });

  for (let index = currentIndex; index >= 0; index -= 1) {
    const outcome = outcomes[index];
    if (outcome.skipped) continue;
    if (index === currentIndex && latestPeriodIsOpen && !outcome.complete) continue;
    if (!outcome.complete) break;
    currentStreak += 1;
  }

  const total = Object.values(state.entries).reduce((sum, entries) => {
    const entry = entries[habit.id];
    return hasLoggedValue(entry) ? sum + Math.max(0, entry.value || 0) : sum;
  }, 0);

  const eligible = outcomes.filter((outcome, index) => (
    !outcome.skipped
    && !(index === currentIndex && latestPeriodIsOpen && !outcome.hasEntry)
  ));
  const ratioTotal = eligible.reduce((sum, outcome) => sum + outcome.ratio, 0);

  return {
    currentStreak,
    bestStreak,
    consistency: eligible.length ? ratioTotal / eligible.length : 0,
    total,
    periods: eligible.length,
  };
}

export function formatNumber(value: number) {
  if (!Number.isFinite(value)) return '0';
  if (Math.abs(value) >= 1000) {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, notation: 'compact' }).format(value);
  }

  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);
}

export function formatValue(value: number, habit: Habit) {
  if (habit.metric === 'check') {
    return `${formatNumber(value)} ${habit.unit || (value === 1 ? 'time' : 'times')}`;
  }
  return `${formatNumber(value)}${habit.unit ? ` ${habit.unit}` : ''}`;
}

export function goalLabel(habit: Habit) {
  const direction = habit.direction === 'atMost' ? '≤ ' : '';
  return `${direction}${formatValue(habit.target, habit)} / ${habit.period}`;
}

export function scheduleLabel(habit: Habit) {
  if (habit.period === 'week') return 'Flexible weekly goal';
  if (habit.period === 'month') return 'Flexible monthly goal';
  if (habit.schedule.type === 'everyday') return 'Every day';
  if (habit.schedule.type === 'interval') {
    const suffix = habit.schedule.every === 1 ? habit.schedule.unit : `${habit.schedule.unit}s`;
    return `Every ${habit.schedule.every} ${suffix}`;
  }

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  if (habit.schedule.days.join(',') === '1,2,3,4,5') return 'Weekdays';
  return [1, 2, 3, 4, 5, 6, 0]
    .filter((day) => habit.schedule.type === 'selectedDays' && habit.schedule.days.includes(day))
    .map((day) => dayNames[day])
    .join(', ');
}

export function getIntensityLevel(ratio: number) {
  if (ratio <= 0) return 0;
  if (ratio < 0.4) return 1;
  if (ratio < 0.7) return 2;
  if (ratio < 1) return 3;
  return 4;
}

/**
 * Habit strength, adapted from Loop Habit Tracker's exponentially smoothed
 * score: each resolved goal period pulls the score toward that period's
 * completion ratio, so misses fade strength gradually instead of resetting
 * it — roughly half the strength is lost after 13 straight misses.
 * Skipped periods and the still-open current period leave the score untouched.
 */
export function getHabitStrength(habit: Habit, state: TrackerState, endDate = new Date()): number {
  const checkpoints = getHabitCheckpoints(habit, state, endDate);
  if (!checkpoints.length) return 0;
  const actualPeriod = getPeriodBounds(habit.period, endDate, state.profile.weekStartsOn);
  const latest = checkpoints[checkpoints.length - 1];
  const latestPeriodIsOpen = Boolean(
    latest
    && isHabitActiveOn(habit, endDate)
    && toDateKey(latest) === toDateKey(actualPeriod.start),
  );
  const multiplier = Math.pow(0.5, 1 / 13);
  let score = 0;
  checkpoints.forEach((checkpoint, index) => {
    const outcome = getHabitPeriodProgress(habit, checkpoint, state);
    if (outcome.skipped) return;
    if (index === checkpoints.length - 1 && latestPeriodIsOpen && !outcome.hasEntry) return;
    score = score * multiplier + clamp(outcome.ratio) * (1 - multiplier);
  });
  return score;
}

export const STREAK_MILESTONES = [7, 14, 30, 60, 100, 180, 365];

export function reachedMilestone(streak: number) {
  let reached = 0;
  for (const milestone of STREAK_MILESTONES) {
    if (streak >= milestone) reached = milestone;
    else break;
  }
  return reached;
}

export function nextMilestone(streak: number) {
  return STREAK_MILESTONES.find((milestone) => milestone > streak) ?? null;
}

export interface RecentComparison {
  currentRatio: number;
  previousRatio: number;
  currentMet: number;
  currentPeriods: number;
  previousPeriods: number;
  /** Percentage-point change from the previous window, or null when there is no earlier window. */
  deltaPoints: number | null;
}

/**
 * Compares the trailing `windowDays` period (ending on `endDate`) against the
 * immediately preceding `windowDays` window, ignoring skipped and still-open
 * periods.
 */
export function getHabitRecentComparison(
  habit: Habit,
  state: TrackerState,
  endDate = new Date(),
  windowDays = 30,
): RecentComparison {
  const end = minDate(endDate, new Date());
  const currentStart = addDays(end, -(windowDays - 1));
  const previousEnd = addDays(currentStart, -1);
  const previousStart = addDays(previousEnd, -(windowDays - 1));
  const actualPeriod = getPeriodBounds(habit.period, new Date(), state.profile.weekStartsOn);
  const checkpoints = getHabitCheckpoints(habit, state, end);

  const summarize = (from: Date, to: Date) => {
    const fromKey = toDateKey(from);
    const toKey = toDateKey(to);
    const eligible = checkpoints
      .filter((day) => {
        const key = toDateKey(day);
        return key >= fromKey && key <= toKey;
      })
      .map((day) => ({ day, outcome: getHabitPeriodProgress(habit, day, state) }))
      .filter(({ day, outcome }) => {
        if (outcome.skipped) return false;
        const isOpen = isHabitActiveOn(habit, new Date()) && toDateKey(day) === toDateKey(actualPeriod.start);
        return !(isOpen && !outcome.hasEntry);
      });
    const ratio = eligible.length
      ? eligible.reduce((sum, item) => sum + item.outcome.ratio, 0) / eligible.length
      : 0;
    const met = eligible.filter((item) => item.outcome.complete).length;
    return { ratio, met, periods: eligible.length };
  };

  const current = summarize(currentStart, end);
  const previous = summarize(previousStart, previousEnd);
  return {
    currentRatio: current.ratio,
    previousRatio: previous.ratio,
    currentMet: current.met,
    currentPeriods: current.periods,
    previousPeriods: previous.periods,
    deltaPoints: previous.periods > 0 && current.periods > 0
      ? Math.round((current.ratio - previous.ratio) * 100)
      : null,
  };
}
