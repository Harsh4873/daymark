import { describe, expect, it } from 'vitest';
import { duplicateHabit } from './habitTemplates';
import { suggestLook } from './habitLook';
import { glyphOf, isExtraGlyph, legacyIconFor } from './icons';
import { archiveItems, restoreArchived } from './lists/edits';
import { INBOX_ID, liveLists, liveTasks } from './lists/model';
import { parseListsState } from './lists/parse';
import { inbox, list, lists, task } from './lists/test-lists';
import { getTodayTasks } from './lists/today';
import { HABIT_ICONS, createInitialState, type Habit } from './model';
import { findRoutineItems, listSlots, planRoutineMove, titleStartMinutes } from './routine';
import { parseTrackerState } from './store';

const TODAY = '2026-07-12';
const noon = (day: number) => new Date(2026, 6, day, 12).toISOString();

describe('titleStartMinutes', () => {
  it('reads the start of a time range in a list title', () => {
    expect(titleStartMinutes('7:30 - 12')).toBe(7 * 60 + 30);
    expect(titleStartMinutes('# 12 - 5')).toBe(12 * 60);
    expect(titleStartMinutes('6pm - 9pm')).toBe(18 * 60);
    expect(titleStartMinutes('Groceries')).toBeUndefined();
    expect(titleStartMinutes('Buy 2 lamps')).toBeUndefined();
  });

  it('reads a bare hour as the half of the day that comes after the list before it', () => {
    expect(titleStartMinutes('5 - 10', 12 * 60)).toBe(17 * 60);
    expect(titleStartMinutes('5 - 10')).toBe(5 * 60);
  });

  it('gives Harsh’s three lists the morning, afternoon and evening', () => {
    const morning = list('a', { title: '7:30 - 12', order: 1 });
    const afternoon = list('b', { title: '12 - 5', order: 2 });
    const evening = list('c', { title: '5 - 10', order: 3 });
    const slots = listSlots([evening, morning, afternoon, list('d', { title: 'Evening', order: 4 }), list('e', { title: 'Things I am fixing', order: 5 })]);
    expect(Object.fromEntries(slots)).toEqual({ a: 'morning', b: 'afternoon', c: 'evening', d: 'evening' });
  });
});

describe('suggestLook', () => {
  it('picks an icon that fits the name', () => {
    const glyphs = [
      'Water + creatine', 'Mantra walk in the sunlight', 'Workout from the gym page', 'Cold shower',
      'Meditate', 'Journal', 'Yoga nidra / NSDR', 'Work blocks', 'Cardio', 'Religious reading', 'Paper book', 'Lights out 10:30',
    ].map((name) => suggestLook(name).glyph);
    expect(glyphs).toEqual([
      'glass', 'sunrise', 'dumbbell', 'snowflake', 'flower', 'notebook', 'moon', 'laptop', 'heart', 'scroll', 'book', 'lights-out',
    ]);
  });

  it('gives habits made together their own icons where it can', () => {
    const first = suggestLook('Read the news');
    const second = suggestLook('Read before bed', 'evening', new Set([first.glyph]));
    expect(second.glyph).not.toBe(first.glyph);
  });

  it('falls back to an icon for the time of day', () => {
    expect(suggestLook('Something new', 'evening').glyph).toBe('sunset');
  });

  it('keeps one of the first fourteen icons for older copies of Daymark', () => {
    expect(legacyIconFor('snowflake')).toBe('droplet');
    expect(HABIT_ICONS).toContain(legacyIconFor('lights-out'));
    expect(isExtraGlyph('book')).toBe(false);
  });
});

describe('findRoutineItems and planRoutineMove', () => {
  const morning = list('m', { title: '7:30 - 12', order: 1 });
  const evening = list('e', { title: '5 - 10', order: 3 });
  const afternoon = list('a', { title: '12 - 5', order: 2 });
  const groceries = list('g', { title: 'Groceries', order: 4 });
  const state = lists([inbox, morning, afternoon, evening, groceries], [
    task('water', { sectionId: 'm', title: 'Water + creatine', done: true, completedAt: noon(12), order: 1 }),
    task('walk', { sectionId: 'm', title: 'Mantra walk in the sunlight', done: true, completedAt: noon(10), order: 2 }),
    task('cardio', { sectionId: 'a', title: 'Cardio' }),
    task('lights', { sectionId: 'e', title: 'Lights out 10:30', order: 1 }),
    task('read', { sectionId: 'e', title: 'Paper book', order: 2 }),
    task('eggs', { sectionId: 'g', title: 'Eggs' }),
    task('call', { title: 'Call mom', daypart: 'evening' }),
    task('old', { title: 'Old thing', daypart: 'morning', done: true, completedAt: noon(2) }),
  ]);

  it('finds the routine lists and tasks added to a part of the day', () => {
    const groups = findRoutineItems(state, [], TODAY);
    expect(groups.map((group) => [group.list.id, group.items.map((item) => [item.task.id, item.slot])])).toEqual([
      ['m', [['water', 'morning'], ['walk', 'morning']]],
      ['a', [['cardio', 'afternoon']]],
      ['e', [['lights', 'evening'], ['read', 'evening']]],
      [INBOX_ID, [['call', 'evening']]],
    ]);
    expect(groups[0].items[0].checkedToday).toBe(true);
    expect(groups[0].items[1].checkedToday).toBe(false);
  });

  it('makes one habit each, checks the ones done today, and puts the old lists away', () => {
    const groups = findRoutineItems(state, [], TODAY);
    const chosen = new Set(groups.flatMap((group) => group.items.map((item) => item.task.id)));
    const move = planRoutineMove(state, groups, chosen, TODAY);
    expect(move.habits.map((habit) => [habit.name, habit.timeSlot, glyphOf(habit)])).toEqual([
      ['Water + creatine', 'morning', 'glass'],
      ['Mantra walk in the sunlight', 'morning', 'sunrise'],
      ['Cardio', 'afternoon', 'heart'],
      ['Lights out 10:30', 'evening', 'lights-out'],
      ['Paper book', 'evening', 'book'],
      ['Call mom', 'evening', 'users'],
    ]);
    expect(move.habits.every((habit) => HABIT_ICONS.includes(habit.icon) && habit.startDate === TODAY)).toBe(true);
    expect(move.checkedHabitIds).toEqual([move.habits[0].id]);
    expect(move.taskIds).toHaveLength(6);
    expect(move.listIds).toEqual(['m', 'a', 'e']);
  });

  it('skips a habit that already exists and keeps a list with something left in it', () => {
    const existing = parseTrackerState({
      ...createInitialState(),
      habits: [{ ...baseHabit, id: 'h1', name: 'cardio' }],
    }).habits;
    const groups = findRoutineItems(state, existing, TODAY);
    const chosen = new Set(['cardio', 'lights']);
    const move = planRoutineMove(state, groups, chosen, TODAY);
    expect(move.habits.map((habit) => habit.name)).toEqual(['Lights out 10:30']);
    expect(move.taskIds).toEqual(['cardio', 'lights']);
    expect(move.listIds).toEqual(['a']);
  });
});

describe('archived lists and tasks', () => {
  const morning = list('m', { title: '7:30 - 12', order: 2000 });
  const state = lists([inbox, morning], [task('water', { sectionId: 'm', title: 'Water' }), task('eggs')]);

  it('hide from Today and the lists but stay saved, and come back', () => {
    const archived = archiveItems(state, noon(12), { listIds: ['m'], taskIds: ['water'] });
    expect(liveLists(archived).map((item) => item.id)).toEqual([INBOX_ID]);
    expect(liveTasks(archived).map((item) => item.id)).toEqual(['eggs']);
    expect(getTodayTasks(archived, TODAY).lists.map((group) => group.list.id)).toEqual([INBOX_ID]);
    const reread = parseListsState(JSON.parse(JSON.stringify(archived)));
    expect(reread.tasks.find((item) => item.id === 'water')?.archivedAt).toBe(noon(12));
    const back = restoreArchived(reread, noon(13), 'm');
    expect(liveLists(back).map((item) => item.id)).toEqual([INBOX_ID, 'm']);
    expect(liveTasks(back).map((item) => item.id).sort()).toEqual(['eggs', 'water']);
  });
});

const baseHabit: Habit = {
  id: 'h',
  name: 'h',
  category: 'Health',
  icon: 'activity',
  color: '#b8f35b',
  metric: 'check',
  target: 1,
  unit: 'times',
  period: 'day',
  direction: 'atLeast',
  schedule: { type: 'everyday' },
  timeSlot: 'anytime',
  increment: 1,
  startDate: '2026-07-01',
  createdAt: '2026-07-01T12:00:00.000Z',
  updatedAt: '2026-07-01T12:00:00.000Z',
  order: 0,
};

describe('saved habits with the newer icons', () => {
  it('keep the glyph and points, and drop ones this version doesn’t know', () => {
    const state = {
      ...createInitialState(),
      habits: [
        { ...baseHabit, id: 'a', glyph: 'snowflake', icon: 'droplet', points: 20 },
        { ...baseHabit, id: 'b', glyph: 'from-the-future', points: 9000 },
      ],
    };
    const parsed = parseTrackerState(JSON.parse(JSON.stringify(state)));
    expect(parsed.habits[0]).toMatchObject({ glyph: 'snowflake', icon: 'droplet', points: 20 });
    expect(parsed.habits[1].glyph).toBeUndefined();
    expect(parsed.habits[1].points).toBeUndefined();
  });
});

describe('duplicateHabit', () => {
  it('clones goal and look with a new id starting today and no archive history', () => {
    const source: Habit = {
      ...baseHabit,
      id: 'orig',
      name: 'Run',
      glyph: 'flame',
      points: 25,
      schedule: { type: 'selectedDays', days: [1, 3, 5] },
      archivedAt: '2026-07-05',
      pauses: [{ start: '2026-07-05' }],
    };
    const copy = duplicateHabit(source, TODAY);
    expect(copy.id).not.toBe(source.id);
    expect(copy).toMatchObject({
      name: 'Run copy',
      glyph: 'flame',
      points: 25,
      startDate: TODAY,
      schedule: { type: 'selectedDays', days: [1, 3, 5] },
    });
    expect(copy.archivedAt).toBeUndefined();
    expect(copy.pauses).toBeUndefined();
    if (copy.schedule.type === 'selectedDays') copy.schedule.days.push(0);
    expect(source.schedule).toEqual({ type: 'selectedDays', days: [1, 3, 5] });
  });
});
