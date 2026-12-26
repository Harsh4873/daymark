import { daypartForMinutes, type Daypart } from '../day-slots';
import type { Task } from './model';

export const DEFAULT_TIMER_MINUTES = 25;
const DAY = 24 * 60;
const NOON = 12 * 60;
const MIN_DURATION = 5;
const MAX_DURATION = 720;
const MAX_TIMER = 180;

export function isValidStartMin(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < DAY;
}

export function isValidDurationMin(value: unknown): value is number {
  return typeof value === 'number'
    && Number.isInteger(value)
    && value >= MIN_DURATION
    && value <= MAX_DURATION;
}

export function formatClock(minutes: number): string {
  const hour = Math.floor(minutes / 60) % 24;
  const minute = minutes % 60;
  const shownHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${shownHour}${minute ? `:${String(minute).padStart(2, '0')}` : ''} ${hour >= 12 ? 'PM' : 'AM'}`;
}

export function formatClockRange(startMin: number, durationMin?: number): string {
  return durationMin ? `${formatClock(startMin)} to ${formatClock(startMin + durationMin)}` : formatClock(startMin);
}

/** Between "09:30", the value of a time field, and minutes after midnight. */
export function toTimeInput(minutes: number | undefined) {
  if (minutes === undefined) return '';
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export function fromTimeInput(value: string): number | undefined {
  const match = value.match(/^(\d{2}):(\d{2})/);
  const minutes = match ? Number(match[1]) * 60 + Number(match[2]) : undefined;
  return isValidStartMin(minutes) ? minutes : undefined;
}

interface Clock {
  minutes: number;
  /** False for "3:15", which could be either half of the day. */
  exact: boolean;
}

function readClock(raw: string, half?: 'a' | 'p'): Clock | undefined {
  const match = raw.trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(?:([ap])\.?m\.?)?$/);
  if (!match) return undefined;
  const hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  const suffix = match[3] ?? half;
  if (minute > 59) return undefined;
  if (suffix) {
    if (hour < 1 || hour > 12) return undefined;
    return { minutes: (hour % 12) * 60 + minute + (suffix === 'p' ? NOON : 0), exact: true };
  }
  if (hour > 23) return undefined;
  return { minutes: hour * 60 + minute, exact: hour === 0 || hour > 12 || match[1].startsWith('0') };
}

/** "3:15 Review" means the afternoon, unless it sits under a Morning heading. */
function pickHalf({ minutes, exact }: Clock, daypart?: Daypart) {
  if (exact || minutes >= NOON || daypart === 'morning') return minutes;
  return daypart || minutes < 6 * 60 ? minutes + NOON : minutes;
}

const CLOCK = String.raw`\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?`;
const LEADING_RANGE = new RegExp(String.raw`^(${CLOCK})\s*(?:-|–|—|to)\s*(${CLOCK})(?!\w|:\d)`, 'i');
const LEADING_CLOCK = /^(\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)|\d{1,2}:\d{2})(?!\w|:\d)/i;
const LEADING_LENGTH = /^\s*\((\d{1,3})\s*m(?:in(?:ute)?s?)?\)/i;

/** Which half of the day a clock names: "a", "p", or neither. */
function halfOf(clock: string) {
  return clock.trim().toLowerCase().match(/([ap])\.?m\.?$/)?.[1] as 'a' | 'p' | undefined;
}

function readRange(startText: string, endText: string, daypart?: Daypart) {
  const endHalf = halfOf(endText);
  const startHalf = halfOf(startText);
  // "10-20 min walk" is an amount, not ten o'clock to eight.
  if (!endHalf && !startHalf && !(startText.includes(':') && endText.includes(':'))) return undefined;

  if (!startHalf && endHalf) {
    // "9-11am" starts in the morning, and so does "9-5pm".
    const end = readClock(endText)?.minutes;
    for (const half of [endHalf, endHalf === 'p' ? 'a' : 'p'] as const) {
      const start = readClock(startText, half)?.minutes;
      if (start !== undefined && end !== undefined && isValidDurationMin(end - start)) {
        return { startMin: start, durationMin: end - start };
      }
    }
    return undefined;
  }

  const first = readClock(startText);
  const last = readClock(endText);
  if (!first || !last) return undefined;
  const start = pickHalf(first, daypart);
  let end = last.minutes;
  if (end <= start) end += last.exact ? DAY : NOON;
  return isValidDurationMin(end - start) ? { startMin: start, durationMin: end - start } : undefined;
}

export interface TimedTitle {
  title: string;
  startMin?: number;
  durationMin?: number;
}

/**
 * Takes a clock time off the front of a task: "9:00-11:30am Deep work" or
 * "7pm Call home". `daypart` is the heading it was pasted under, if any.
 */
export function readLeadingTime(text: string, daypart?: Daypart): TimedTitle {
  const title = text.trim();
  const range = title.match(LEADING_RANGE);
  const clock = title.match(LEADING_CLOCK);
  let used = 0;
  let time: Omit<TimedTitle, 'title'> | undefined;

  if (range) {
    time = readRange(range[1], range[2], daypart);
    used = range[0].length;
  }
  if (!time && clock) {
    const start = readClock(clock[1]);
    if (start) time = { startMin: pickHalf(start, daypart) };
    used = clock[0].length;
  }
  if (!time) return { title };

  let rest = title.slice(used);
  const length = time.durationMin === undefined ? rest.match(LEADING_LENGTH) : null;
  if (length) {
    rest = rest.slice(length[0].length);
    if (isValidDurationMin(Number(length[1]))) time.durationMin = Number(length[1]);
  }
  rest = rest.replace(/^\s*[-–—:,.|]*\s*/, '');
  return rest ? { title: rest, ...time } : { title };
}

/** The part of the day a task belongs to, if it has one. */
export function taskDaypart(task: Pick<Task, 'daypart' | 'startMin'>): Daypart | undefined {
  if (task.daypart) return task.daypart;
  return task.startMin === undefined ? undefined : daypartForMinutes(task.startMin);
}

/** The minutes a title asks for: "Study 45 min", "Stretch 10-20 minutes", "Read 1.5 hours". */
export function minutesInTitle(title: string): number | undefined {
  const text = title.toLowerCase();
  const range = text.match(/\b(\d{1,3})\s*(?:-|–|—|to)\s*(\d{1,3})\s*-?\s*min(?:ute)?s?\b/);
  if (range) {
    const low = Number(range[1]);
    const high = Number(range[2]);
    if (low > 0 && high >= low && high <= MAX_TIMER) return Math.round((low + high) / 2);
  }
  const single = text.match(/\b(\d{1,3})\s*-?\s*min(?:ute)?s?\b/);
  if (single) {
    const value = Number(single[1]);
    if (value >= 1 && value <= MAX_TIMER) return value;
  }
  const hours = text.match(/\b(\d{1,2}(?:\.\d{1,2})?)\s*-?\s*(?:h|hrs?|hours?)\b/);
  if (hours) {
    const value = Math.round(Number(hours[1]) * 60);
    if (value >= 1 && value <= MAX_TIMER) return value;
  }
  return undefined;
}

type Timeable = Pick<Task, 'title' | 'durationMin'>;

/** Tasks that say how long they take get a timer button right on the row. */
export function namesALength(task: Timeable) {
  return minutesInTitle(task.title) !== undefined || task.durationMin !== undefined;
}

export function timerMinutes(task: Timeable): number {
  const named = minutesInTitle(task.title);
  if (named !== undefined) return named;
  if (isValidDurationMin(task.durationMin)) return Math.min(90, task.durationMin);
  return DEFAULT_TIMER_MINUTES;
}
