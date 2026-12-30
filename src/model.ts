import type { HabitGlyphId } from './icons';

export type GoalPeriod = 'day' | 'week' | 'month';
export type MetricType = 'check' | 'count' | 'duration' | 'quantity' | 'distance';
export type GoalDirection = 'atLeast' | 'atMost';
export type TimeSlot = 'morning' | 'afternoon' | 'evening' | 'anytime';
export type ThemePreference = 'dark' | 'light' | 'system';

export type HabitIcon =
  | 'activity'
  | 'book'
  | 'brain'
  | 'briefcase'
  | 'code'
  | 'droplet'
  | 'dumbbell'
  | 'footprints'
  | 'heart'
  | 'leaf'
  | 'moon'
  | 'pencil'
  | 'sun'
  | 'users';

export type HabitSchedule =
  | { type: 'everyday' }
  | { type: 'selectedDays'; days: number[] }
  | { type: 'interval'; every: number; unit: 'day' | 'week' };

export interface Habit {
  id: string;
  name: string;
  category: string;
  icon: HabitIcon;
  color: string;
  metric: MetricType;
  target: number;
  unit: string;
  period: GoalPeriod;
  direction: GoalDirection;
  schedule: HabitSchedule;
  timeSlot: TimeSlot;
  increment: number;
  startDate: string;
  createdAt: string;
  updatedAt: string;
  order: number;
  archivedAt?: string;
  pauses?: Array<{ start: string; end?: string }>;
  /** A newer icon. `icon` still holds one of the first fourteen for older copies of Daymark. */
  glyph?: HabitGlyphId;
  /** Points for finishing it on a day. Ten when unset. */
  points?: number;
}

export interface HabitEntry {
  value: number;
  hasValue?: boolean;
  skipped?: boolean;
  note?: string;
  updatedAt: string;
}

/** Daily goal, points and stakes. Slate's streak game, kept with the profile so it syncs. */
export interface PointsSettings {
  /** Points and levels shown. The daily goal and streak show either way. */
  on: boolean;
  /** Percent of the day to finish to keep the streak going. */
  goalPct: number;
  reward: string;
  penalty: string;
  /** Points Slate recorded per day on this device, copied once so they count here. */
  earlier?: Record<string, { xp: number; goalMet: boolean; perfect: boolean }>;
}

export interface TrackerProfile {
  displayName: string;
  weekStartsOn: 0 | 1;
  theme: ThemePreference;
  updatedAt: string;
  lastBackupAt?: string;
  points?: PointsSettings;
}

export interface TrackerState {
  version: 2;
  generationId: string;
  generationUpdatedAt: string;
  generationPending: boolean;
  profile: TrackerProfile;
  habits: Habit[];
  entries: Record<string, Record<string, HabitEntry>>;
}

export const CATEGORY_SUGGESTIONS = [
  'Movement',
  'Mind',
  'Health',
  'Craft',
  'Relationships',
  'Recovery',
];

export const HABIT_COLORS = [
  '#b8f35b',
  '#8d7cff',
  '#ff8e64',
  '#58c9d6',
  '#f4c95d',
  '#f47ea8',
  '#69d69c',
  '#73a7ff',
];

export const HABIT_ICONS: HabitIcon[] = [
  'activity',
  'dumbbell',
  'footprints',
  'book',
  'brain',
  'code',
  'briefcase',
  'droplet',
  'heart',
  'leaf',
  'moon',
  'pencil',
  'sun',
  'users',
];

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function makeHabitId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }

  return `habit-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function makeGenerationId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }

  return `generation-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

interface InitialStateOptions {
  generationId?: string;
  generationUpdatedAt?: string;
  generationPending?: boolean;
  now?: string;
  startDate?: string;
}

/** A new tracker has no name attached to it until its owner types one. */
export const DEFAULT_DISPLAY_NAME = '';

export function createInitialState(options: InitialStateOptions = {}): TrackerState {
  const now = options.now ?? new Date().toISOString();
  const generationId = options.generationId ?? 'local-v1';
  const generationUpdatedAt = options.generationUpdatedAt
    ?? (generationId === 'local-v1' ? '1970-01-01T00:00:00.000Z' : now);
  const entityUpdatedAt = generationId === 'local-v1' ? generationUpdatedAt : now;

  return {
    version: 2,
    generationId,
    generationUpdatedAt,
    generationPending: options.generationPending ?? false,
    profile: {
      displayName: DEFAULT_DISPLAY_NAME,
      weekStartsOn: 1,
      // Until the owner picks Dark or Light, Daymark follows the device.
      theme: 'system',
      updatedAt: entityUpdatedAt,
    },
    habits: [],
    entries: {},
  };
}
