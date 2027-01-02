import { toDateKey } from './dates';
import { HABIT_COLORS, makeHabitId, type Habit } from './model';

export function createHabit(overrides: Partial<Habit> = {}): Habit {
  const now = new Date().toISOString();
  return {
    id: makeHabitId(),
    name: '',
    category: 'Health',
    icon: 'activity',
    color: HABIT_COLORS[0],
    metric: 'check',
    target: 1,
    unit: 'times',
    period: 'day',
    direction: 'atLeast',
    schedule: { type: 'everyday' },
    timeSlot: 'anytime',
    increment: 1,
    startDate: toDateKey(new Date()),
    createdAt: now,
    updatedAt: now,
    order: 0,
    ...overrides,
  };
}

/** Creates an unlocked copy of an existing habit starting on `startDate` so changing a locked goal takes one step. */
export function duplicateHabit(source: Habit, startDate = toDateKey(new Date())): Habit {
  const copy = createHabit({
    name: `${source.name} copy`,
    category: source.category,
    icon: source.icon,
    glyph: source.glyph,
    color: source.color,
    metric: source.metric,
    target: source.target,
    unit: source.unit,
    period: source.period,
    direction: source.direction,
    schedule: source.schedule.type === 'selectedDays'
      ? { type: 'selectedDays', days: [...source.schedule.days] }
      : { ...source.schedule },
    timeSlot: source.timeSlot,
    increment: source.increment,
    points: source.points,
    startDate,
  });
  if (copy.glyph === undefined) delete copy.glyph;
  if (copy.points === undefined) delete copy.points;
  return copy;
}

export const QUICK_STARTS: Array<{ label: string; copy: string; habit: Partial<Habit> }> = [
  {
    label: 'Meditate',
    copy: '10 min daily',
    habit: { name: 'Meditate', category: 'Mind', icon: 'leaf', color: '#69d69c', metric: 'duration', target: 10, unit: 'min', increment: 5, timeSlot: 'morning' },
  },
  {
    label: 'Hydrate',
    copy: '8 glasses daily',
    habit: { name: 'Hydrate', category: 'Health', icon: 'droplet', color: '#58c9d6', metric: 'quantity', target: 8, unit: 'glasses', increment: 1 },
  },
  {
    label: 'Push-ups',
    copy: '30 reps daily',
    habit: { name: 'Push-ups', category: 'Movement', icon: 'activity', color: '#ff8e64', metric: 'count', target: 30, unit: 'reps', increment: 5 },
  },
  {
    label: 'Sleep',
    copy: '8 hr daily',
    habit: { name: 'Sleep', category: 'Recovery', icon: 'moon', color: '#8d7cff', metric: 'duration', target: 8, unit: 'hr', increment: 0.5, timeSlot: 'morning' },
  },
  {
    label: 'Call family',
    copy: 'Once a week',
    habit: { name: 'Call family', category: 'Relationships', icon: 'users', color: '#f47ea8', metric: 'check', target: 1, unit: 'call', period: 'week' },
  },
  {
    label: 'Social media',
    copy: 'Stay under 60 min',
    habit: { name: 'Social media', category: 'Mind', icon: 'brain', color: '#f4c95d', metric: 'duration', target: 60, unit: 'min', increment: 5, direction: 'atMost', timeSlot: 'evening' },
  },
];
