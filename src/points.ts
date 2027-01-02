import { addDays, fromDateKey, toDateKey } from './dates';
import { DAYPARTS, type Daypart } from './day-slots';
import { getTodayTasks } from './lists/today';
import type { ListsState, Task } from './lists/model';
import { isValidDurationMin, taskDaypart } from './lists/task-time';
import { getEntry, getHabitDayAttention, isHabitActiveOn } from './metrics';
import type { Habit, PointsSettings, TrackerState } from './model';

/**
 * Slate's streak game, worked out from what Daymark already saves: habit
 * check-ins and tasks. Nothing extra is recorded per day, so every synced
 * device shows the same points, and old check-ins count too.
 */

export const DEFAULT_POINTS: PointsSettings = { on: true, goalPct: 80, reward: '', penalty: '' };
export const GOAL_PRESETS = [60, 75, 80, 90, 100] as const;
export const HABIT_POINT_PRESETS = [5, 10, 15, 20, 30, 50] as const;
export const DEFAULT_HABIT_POINTS = 10;
export const COMBO_WINDOW_MS = 15 * 60_000;
export const PART_CLEAR_BONUS = 30;
export const PERFECT_DAY_BONUS = 100;
export const MAX_SHIELDS = 3;
/** How far back the streak is worked out. */
const MAX_DAYS = 730;

export function pointsSettings(profile: TrackerState['profile']): PointsSettings {
  return profile.points ?? DEFAULT_POINTS;
}

export function habitPointValue(habit: Pick<Habit, 'points'>): number {
  const value = habit.points;
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 500 ? value : DEFAULT_HABIT_POINTS;
}

/** The same rule Slate used: a task's own points, else longer tasks and higher priority are worth more. */
export function taskPointValue(task: Pick<Task, 'points' | 'durationMin' | 'priority'>): number {
  if (typeof task.points === 'number' && Number.isInteger(task.points) && task.points >= 1 && task.points <= 500) {
    return task.points;
  }
  if (isValidDurationMin(task.durationMin)) {
    if (task.durationMin >= 90) return 30;
    if (task.durationMin >= 45) return 20;
    if (task.durationMin >= 20) return 15;
  }
  if (task.priority === 'high') return 20;
  if (task.priority === 'medium') return 15;
  return 10;
}

export function comboMultiplier(comboCount: number): number {
  if (comboCount >= 6) return 2.5;
  if (comboCount >= 4) return 2;
  if (comboCount >= 2) return 1.5;
  return 1;
}

/** One thing to do on a day: a habit or a task. */
export interface DayItem {
  id: string;
  done: boolean;
  /** Points before any combo or bonus. */
  base: number;
  slot?: Daypart;
  /** When it was checked, for combos. */
  at?: number;
}

export interface DayScore {
  dateKey: string;
  total: number;
  done: number;
  pct: number;
  xp: number;
  goalMet: boolean;
  perfect: boolean;
  partsCleared: Daypart[];
  /** How many things were checked in a row, each within 15 minutes of the one before, ending with the last one. */
  combo: number;
  lastAt: number;
}

export function scoreDay(
  dateKey: string,
  items: DayItem[],
  goalPct: number,
  earlier?: { xp: number; goalMet: boolean; perfect: boolean },
): DayScore {
  const total = items.length;
  const finished = items.filter((item) => item.done);
  const done = finished.length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  let xp = 0;
  let combo = 0;
  let previous: number | undefined;
  const timed = finished.filter((item) => typeof item.at === 'number' && Number.isFinite(item.at)).sort((a, b) => a.at! - b.at!);
  for (const item of timed) {
    combo = previous !== undefined && item.at! - previous <= COMBO_WINDOW_MS ? combo + 1 : 1;
    previous = item.at!;
    xp += Math.round(item.base * comboMultiplier(combo));
  }
  const lastAt = previous ?? 0;
  for (const item of finished) if (!timed.includes(item)) xp += item.base;

  const partsCleared = DAYPARTS.filter((part) => {
    const inPart = items.filter((item) => item.slot === part);
    return inPart.length > 0 && inPart.every((item) => item.done);
  });
  xp += partsCleared.length * PART_CLEAR_BONUS;
  const perfect = total > 0 && done === total;
  if (perfect) xp += PERFECT_DAY_BONUS;

  return {
    dateKey,
    total,
    done,
    pct,
    xp: xp + (earlier?.xp ?? 0),
    goalMet: (total > 0 && pct >= goalPct) || earlier?.goalMet === true,
    perfect: perfect || earlier?.perfect === true,
    partsCleared,
    combo,
    lastAt,
  };
}

function timeOf(value: string | undefined) {
  const time = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(time) ? time : undefined;
}

/** The habits that count on a day. Skipped ones and weekly goals with nothing logged that day are left out. */
export function habitItems(state: TrackerState, date: Date): DayItem[] {
  const items: DayItem[] = [];
  for (const habit of state.habits) {
    if (!isHabitActiveOn(habit, date)) continue;
    const attention = getHabitDayAttention(habit, date, state);
    if (attention === 'unscheduled' || attention === 'optional') continue;
    const entry = getEntry(state, habit.id, date);
    if (entry?.skipped) continue;
    const done = attention === 'satisfied';
    items.push({
      id: habit.id,
      done,
      base: habitPointValue(habit),
      slot: habit.period === 'day' && habit.timeSlot !== 'anytime' ? habit.timeSlot : undefined,
      at: done ? timeOf(entry?.updatedAt) : undefined,
    });
  }
  return items;
}

function taskItem(task: Task, done: boolean): DayItem {
  return {
    id: task.id,
    done,
    base: taskPointValue(task),
    slot: taskDaypart(task),
    at: done ? timeOf(task.completedAt) : undefined,
  };
}

/** Everything on Today: habits, plus tasks open now or checked today. */
export function todayItems(state: TrackerState, lists: ListsState, today: Date): DayItem[] {
  const tasks = getTodayTasks(lists, toDateKey(today));
  const taskEntries = [...Object.values(tasks.slots).flat(), ...tasks.lists.flatMap((group) => group.tasks)];
  return [...habitItems(state, today), ...taskEntries.map((item) => taskItem(item.task, item.done))];
}

export type DayStatus = 'perfect' | 'met' | 'shielded' | 'partial' | 'missed' | 'rest' | 'today';

export interface Momentum {
  today: DayScore;
  /** Days in a row with the goal met. Today counts once its goal is met. */
  streak: number;
  best: number;
  shields: number;
  lifetimeXp: number;
  level: LevelInfo;
  statusByDay: Map<string, DayStatus>;
  scoreByDay: Map<string, DayScore>;
}

export interface LevelInfo {
  level: number;
  currentXp: number;
  nextLevelXp: number;
  progressPct: number;
}

/** Level 2 takes 100 points, and each level after that takes 50 more than the one before. */
export function levelFromXp(totalXp: number): LevelInfo {
  let remaining = Math.max(0, Math.round(totalXp));
  let level = 1;
  let need = 100;
  while (remaining >= need) {
    remaining -= need;
    level += 1;
    need = 100 + (level - 1) * 50;
  }
  return { level, currentXp: remaining, nextLevelXp: need, progressPct: Math.min(100, Math.round((remaining / need) * 100)) };
}

/**
 * Tasks checked on each earlier day. Archived ones still count, so moving a
 * list over to habits keeps the points it earned. Lists that start over every
 * day only remember their latest check, so they are left out, as on Today.
 */
function finishedTasksByDay(lists: ListsState): Map<string, DayItem[]> {
  const routine = new Set(lists.sections.filter((list) => list.kind === 'routine').map((list) => list.id));
  const byDay = new Map<string, DayItem[]>();
  for (const task of lists.tasks) {
    if (task.deleted || !task.done || !task.title.trim() || routine.has(task.sectionId)) continue;
    const at = timeOf(task.completedAt ?? task.updatedAt);
    if (at === undefined) continue;
    const key = toDateKey(new Date(at));
    byDay.set(key, [...(byDay.get(key) ?? []), taskItem(task, true)]);
  }
  return byDay;
}

function firstActiveDay(state: TrackerState, settings: PointsSettings, taskDays: Map<string, DayItem[]>, todayKey: string) {
  let first = todayKey;
  for (const key of Object.keys(state.entries)) if (key < first) first = key;
  for (const key of Object.keys(settings.earlier ?? {})) if (key < first) first = key;
  for (const key of taskDays.keys()) if (key < first) first = key;
  const floor = toDateKey(addDays(fromDateKey(todayKey), -MAX_DAYS));
  return first < floor ? floor : first;
}

/**
 * Walks from the first day with anything checked up to today. A day that
 * meets the goal adds one to the streak. A missed day uses a shield if one is
 * left and the streak carries on, otherwise it ends the streak. Finishing
 * everything on a day earns a shield back, up to three. Days with nothing to
 * do don't count either way.
 */
export function computeMomentum(state: TrackerState, lists: ListsState, now = new Date()): Momentum {
  const settings = pointsSettings(state.profile);
  const todayKey = toDateKey(now);
  const statusByDay = new Map<string, DayStatus>();
  const scoreByDay = new Map<string, DayScore>();
  const taskDays = finishedTasksByDay(lists);

  let streak = 0;
  let best = 0;
  let shields = MAX_SHIELDS;
  let lifetimeXp = 0;

  const first = firstActiveDay(state, settings, taskDays, todayKey);
  for (let cursor = fromDateKey(first); toDateKey(cursor) < todayKey; cursor = addDays(cursor, 1)) {
    const key = toDateKey(cursor);
    const earlier = settings.earlier?.[key];
    const score = scoreDay(key, habitItems(state, cursor), settings.goalPct, earlier);
    // Only the tasks finished on an earlier day are known, not the ones left open, so they
    // add their points without counting toward the goal. Slate's record of a day already has its tasks.
    if (!earlier) score.xp += (taskDays.get(key) ?? []).reduce((sum, item) => sum + item.base, 0);
    scoreByDay.set(key, score);
    lifetimeXp += score.xp;

    if (score.total === 0 && !earlier) {
      statusByDay.set(key, 'rest');
      continue;
    }
    if (score.goalMet) {
      streak += 1;
      if (score.perfect) shields = Math.min(MAX_SHIELDS, shields + 1);
      statusByDay.set(key, score.perfect ? 'perfect' : 'met');
    } else if (shields > 0) {
      shields -= 1;
      statusByDay.set(key, 'shielded');
    } else {
      streak = 0;
      statusByDay.set(key, score.done > 0 ? 'partial' : 'missed');
    }
    best = Math.max(best, streak);
  }

  const today = scoreDay(todayKey, todayItems(state, lists, now), settings.goalPct);
  scoreByDay.set(todayKey, today);
  lifetimeXp += today.xp;
  if (today.goalMet) streak += 1;
  best = Math.max(best, streak);
  statusByDay.set(todayKey, today.perfect ? 'perfect' : today.goalMet ? 'met' : 'today');

  return { today, streak, best, shields, lifetimeXp, level: levelFromXp(lifetimeXp), statusByDay, scoreByDay };
}

/** The combo still going right now, or 0 once 15 minutes pass with nothing checked. */
export function liveCombo(today: DayScore, now = Date.now()) {
  return today.combo > 0 && now - today.lastAt <= COMBO_WINDOW_MS ? today.combo : 0;
}

/** After 6 PM with the goal not met yet. */
export function streakAtRisk(today: DayScore, now = new Date()) {
  return today.total > 0 && !today.goalMet && now.getHours() >= 18;
}

export function countdownToMidnight(now = new Date()) {
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const minutes = Math.max(0, Math.round((midnight.getTime() - now.getTime()) / 60_000));
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  if (hours > 0) return rem > 0 ? `${hours} hr ${rem} min left today` : `${hours} hr left today`;
  return `${minutes} min left today`;
}

/* Slate's saved streak, read once so its points carry on here. Slate's own copy is left as it is. */

export const SLATE_MOMENTUM_KEY = 'slate-momentum-v1';

export interface SlateCarryOver {
  earlier: NonNullable<PointsSettings['earlier']>;
  goalPct?: number;
  reward?: string;
  penalty?: string;
}

export function readSlateMomentum(raw: string | null): SlateCarryOver | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const value = data as Record<string, unknown>;
  const earlier: SlateCarryOver['earlier'] = {};
  if (value.history && typeof value.history === 'object') {
    for (const [key, day] of Object.entries(value.history as Record<string, unknown>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !day || typeof day !== 'object') continue;
      const entry = day as Record<string, unknown>;
      const xp = typeof entry.xp === 'number' && Number.isFinite(entry.xp) ? Math.max(0, Math.round(entry.xp)) : 0;
      if (xp === 0 && entry.goalMet !== true && entry.perfect !== true) continue;
      earlier[key] = { xp, goalMet: entry.goalMet === true, perfect: entry.perfect === true };
    }
  }
  const goal = typeof value.dailyTargetPct === 'number' && Number.isFinite(value.dailyTargetPct) ? Math.round(value.dailyTargetPct) : undefined;
  return {
    earlier,
    ...(goal && goal >= 40 && goal <= 100 ? { goalPct: goal } : {}),
    ...(typeof value.stakeReward === 'string' && value.stakeReward.trim() ? { reward: value.stakeReward.slice(0, 120) } : {}),
    ...(typeof value.stakePenalty === 'string' && value.stakePenalty.trim() ? { penalty: value.stakePenalty.slice(0, 120) } : {}),
  };
}

/**
 * Adds Slate's days to the settings without taking any away: a day already
 * here keeps the higher points. Returns null when nothing would change.
 * Today and later are left out, since Today works those out itself.
 */
export function mergeSlateCarryOver(current: PointsSettings | undefined, slate: SlateCarryOver | null, todayKey: string): PointsSettings | null {
  if (!slate) return null;
  const base = current ?? {
    ...DEFAULT_POINTS,
    ...(slate.goalPct ? { goalPct: slate.goalPct } : {}),
    ...(slate.reward ? { reward: slate.reward } : {}),
    ...(slate.penalty ? { penalty: slate.penalty } : {}),
  };
  const earlier = { ...(base.earlier ?? {}) };
  let changed = !current && (Boolean(slate.goalPct) || Boolean(slate.reward) || Boolean(slate.penalty));
  for (const [key, day] of Object.entries(slate.earlier)) {
    if (key >= todayKey) continue;
    const existing = earlier[key];
    const next = {
      xp: Math.max(existing?.xp ?? 0, day.xp),
      goalMet: Boolean(existing?.goalMet || day.goalMet),
      perfect: Boolean(existing?.perfect || day.perfect),
    };
    if (!existing || existing.xp !== next.xp || existing.goalMet !== next.goalMet || existing.perfect !== next.perfect) {
      earlier[key] = next;
      changed = true;
    }
  }
  if (!changed) return null;
  return { ...base, ...(Object.keys(earlier).length ? { earlier } : {}) };
}
