import type { Daypart } from '../day-slots';
import type { ThemePreference } from '../model';

export type TaskPriority = 'high' | 'medium' | 'low';

/** A `routine` list starts unchecked every day. `timeline` only turns up in older saved copies. */
export type ListKind = 'routine' | 'timeline';

export interface ListsSettings {
  /** Not read by Daymark, which keeps its own theme. Older saved copies carry it. */
  theme: ThemePreference;
  hideCompleted: boolean;
  updatedAt: string;
}

export interface TaskList {
  id: string;
  title: string;
  color: string;
  order: number;
  collapsed: boolean;
  kind?: ListKind;
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
  /** Put away, not deleted. Its tasks stay saved and it can be brought back from the Lists page. */
  archivedAt?: string;
}

export interface Task {
  id: string;
  sectionId: string;
  title: string;
  notes: string;
  done: boolean;
  completedAt?: string;
  due?: string;
  priority?: TaskPriority;
  /** How many timers have run to the end on this task. */
  pomodoroCompleted?: number;
  daypart?: Daypart;
  startMin?: number;
  durationMin?: number;
  color?: string;
  points?: number;
  order: number;
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
  /** Put away, for example when it became a habit. Hidden everywhere but the Archived part of Lists. */
  archivedAt?: string;
}

/**
 * Lists began in Slate, the to-do app Daymark took over from. The saved shape
 * keeps its field names (`sections`, `sectionId`) and storage keys, so anything
 * that app saved opens here as it is.
 */
export interface ListsState {
  version: 1;
  settings: ListsSettings;
  sections: TaskList[];
  tasks: Task[];
}

export const LIST_COLORS = [
  { value: '#3a6ea5', name: 'Blue', shown: 'var(--habit-blue)' },
  { value: '#4e5d94', name: 'Violet', shown: 'var(--habit-violet)' },
  { value: '#5c8a6a', name: 'Mint', shown: 'var(--habit-mint)' },
  { value: '#c08a4a', name: 'Gold', shown: 'var(--habit-gold)' },
  { value: '#8a6b9a', name: 'Pink', shown: 'var(--habit-pink)' },
  { value: '#9a6b5c', name: 'Coral', shown: 'var(--habit-coral)' },
  { value: '#5a8a8a', name: 'Teal', shown: 'var(--habit-cyan)' },
  { value: '#6e737b', name: 'Gray', shown: 'var(--text-muted)' },
] as const;

export const DEFAULT_LIST_COLOR: string = LIST_COLORS[0].value;

/** Saved colors stay as they are. On screen they use the same palette as habits. */
export function shownListColor(color: string | undefined) {
  const match = LIST_COLORS.find((item) => item.value === color?.toLowerCase());
  return match?.shown ?? color ?? LIST_COLORS[0].shown;
}

export const PRIORITY_ORDER: TaskPriority[] = ['high', 'medium', 'low'];

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

export const MAX_LIST_TITLE = 200;
export const MAX_TASK_TITLE = 400;
export const MAX_TASK_NOTES = 2000;

export function isPriority(value: unknown): value is TaskPriority {
  return value === 'high' || value === 'medium' || value === 'low';
}

export function isListKind(value: unknown): value is ListKind {
  return value === 'routine' || value === 'timeline';
}

export function isDaypart(value: unknown): value is Daypart {
  return value === 'morning' || value === 'afternoon' || value === 'evening';
}

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

/** New tasks land here unless a list is chosen. The email script files into it by this id. */
export const INBOX_ID = 'starter-inbox';

export function makeId(prefix = 'item') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * One empty Inbox and no example tasks. The Inbox is stamped at epoch 0, so a
 * new device never wins over a real edit of it on another one.
 */
export function createInitialLists(now = new Date(0).toISOString()): ListsState {
  return {
    version: 1,
    settings: { theme: 'system', hideCompleted: false, updatedAt: now },
    sections: [
      {
        id: INBOX_ID,
        title: 'Inbox',
        color: DEFAULT_LIST_COLOR,
        order: 1000,
        collapsed: false,
        createdAt: now,
        updatedAt: now,
      },
    ],
    tasks: [],
  };
}

/** Lists in use: not deleted and not archived. */
export function liveLists(state: ListsState) {
  return state.sections.filter((list) => !list.deleted && !list.archivedAt);
}

/** Tasks in use: not deleted and not archived. */
export function liveTasks(state: ListsState) {
  return state.tasks.filter((task) => !task.deleted && !task.archivedAt);
}

export function isArchived(item: { archivedAt?: string; deleted?: boolean }) {
  return Boolean(item.archivedAt) && !item.deleted;
}
