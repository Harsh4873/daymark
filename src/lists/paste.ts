import { daypartForMinutes, type Daypart } from '../day-slots';
import type { NewList, NewTask } from './edits';
import {
  MAX_LIST_TITLE,
  MAX_TASK_NOTES,
  MAX_TASK_TITLE,
  isDaypart,
  isHexColor,
  isListKind,
  isPriority,
  type ListKind,
} from './model';
import { isValidDurationMin, isValidStartMin, readLeadingTime } from './task-time';

export interface PastePreview {
  lists: NewList[];
  taskCount: number;
  /** Headings with no tasks under them. */
  leftOut: string[];
  format: 'text' | 'json';
}

const DIVIDER_LINE = /^\s*([-*_=])\s*(?:\1\s*){2,}$/;
const BULLET = /^\s*(?:[-•◦▪‣·]\s*(?!-)|[*+–—]\s+|\d{1,3}[.)]\s+)(\S.*)$/;
const CHECKBOX = /^\s*(?:(?:[-*+•◦▪‣·–—]|\d{1,3}[.)])\s*)?(?:\[([ xX]?)\]|([☐☑✅✓✔]))\s*(.*)$/;
const DAILY_TAG = /\s*[[(](?:routine|daily|every ?day)[\])]\s*$/i;
const OLD_TAG = /\s*[[(](?:timebox|timeline)[\])]\s*$/i;
const TIME_WORD = /^(?:in the |this )?(morning|afternoon|evening|night|tonight|any ?time)(?![\p{L}\p{N}])(.*)$/iu;
const IN_BRACKETS = /\([^)]*\)|\[[^\]]*\]/g;
const CLOCKS = /\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?(?:\s*(?:-|–|—|to)\s*\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?)?/gi;

const TIME_WORDS: Record<string, Daypart | undefined> = {
  morning: 'morning',
  afternoon: 'afternoon',
  evening: 'evening',
  night: 'evening',
  tonight: 'evening',
};

function plainText(text: string) {
  return text
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|\s)\*(\S(?:[^*]*\S)?)\*(?=\s|[.,:;!?]|$)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

function headingText(line: string) {
  return plainText(line.replace(/^\s*#{1,6}\s+/, ''))
    .replace(/^[*_\s]+|[*_\s]+$/g, '')
    .replace(/\s*[:：]$/, '')
    .trim();
}

interface TimeLabel {
  daypart?: Daypart;
  /**
   * `divider` is just the time, like "Morning", "Afternoon (12 to 5)" or "Evening, 6-9pm".
   * `label` puts something after it, like "Evening: read 20 pages".
   * `name` only starts with the word, like "Morning routine".
   */
  type: 'divider' | 'label' | 'name';
  rest: string;
}

function readTimeLabel(text: string): TimeLabel | null {
  const match = text.replace(/^[^\p{L}\p{N}]+/u, '').match(TIME_WORD);
  if (!match) return null;
  const daypart = TIME_WORDS[match[1].toLowerCase()];
  const words = match[2].replace(IN_BRACKETS, ' ').replace(CLOCKS, ' ').replace(/[^\p{L}\p{N}]+/gu, '');
  if (!words) return { daypart, type: 'divider', rest: '' };
  const label = match[2].match(/^\s*[:：–—-]\s*(\S.*)$/);
  return label ? { daypart, type: 'label', rest: label[1] } : { daypart, type: 'name', rest: '' };
}

type Line =
  | { type: 'task'; title: string; done: boolean; daypart?: Daypart }
  | { type: 'time'; daypart?: Daypart; daily: boolean }
  | { type: 'heading'; title: string; kind?: ListKind; daypart?: Daypart }
  | { type: 'note'; text: string };

function readBullet(row: string): { title: string; done: boolean } | null {
  const checkbox = row.match(CHECKBOX);
  if (checkbox) {
    const checked = Boolean(checkbox[1]?.trim()) || (Boolean(checkbox[2]) && checkbox[2] !== '☐');
    return { title: checkbox[3], done: checked };
  }
  const bullet = row.match(BULLET);
  return bullet ? { title: bullet[1], done: false } : null;
}

function readLines(text: string): Line[] {
  const rows = text.split(/\r?\n/).filter((row) => row.trim() && !DIVIDER_LINE.test(row));
  const bullets = rows.map(readBullet);
  const hasBullets = bullets.some(Boolean);
  // Broken JSON, not a list.
  if (!hasBullets && /^\s*[[{]/.test(rows[0] ?? '')) return [];

  let afterTask = false;
  return rows.map((row, index): Line => {
    const bullet = bullets[index];
    const words = bullet ? headingText(bullet.title) : headingText(row);
    const time = readTimeLabel(words);
    const followsTask = afterTask;
    afterTask = false;

    // Bullets under "Morning: get moving" make it a heading. On its own it is a task for the morning.
    if (time?.type === 'divider' || (time?.type === 'label' && !bullet && bullets[index + 1])) {
      return { type: 'time', daypart: time.daypart, daily: DAILY_TAG.test(words) };
    }

    // With dashes or checkboxes, every other line is a heading or a note.
    // Without them, every line is a task unless it is clearly a heading.
    if (hasBullets && !bullet && followsTask && /^(?:\t| {2,})/.test(row)) {
      afterTask = true;
      return { type: 'note', text: row.trim() };
    }
    if (time?.type === 'label') {
      afterTask = true;
      return { type: 'task', title: time.rest, done: bullet?.done ?? false, daypart: time.daypart };
    }
    const isTask = bullet || (!hasBullets && !/^\s*#{1,6}\s/.test(row) && !/[:：]\s*$/.test(plainText(row)));
    if (isTask) {
      afterTask = true;
      return { type: 'task', title: bullet?.title ?? row.trim(), done: bullet?.done ?? false };
    }
    return {
      type: 'heading',
      title: words.replace(DAILY_TAG, '').replace(OLD_TAG, '').trim().slice(0, MAX_LIST_TITLE),
      ...(DAILY_TAG.test(words) ? { kind: 'routine' } : {}),
      daypart: time?.daypart,
    };
  });
}

/** "Here's your plan for today:" introduces a list. It isn't a name for one. */
function isIntroduction(title: string) {
  return /^(?:here|this is|below|sure|okay|ok)\b/i.test(title)
    || /[.!?]$/.test(title)
    || title.split(/\s+/).length > 8;
}

/**
 * Turns pasted text into lists. A heading starts a list. Morning, Afternoon and
 * Evening set the time of day for the tasks below them. Tasks with no list of
 * their own go to `fallbackTitle`.
 */
export function parseText(text: string, fallbackTitle: string): PastePreview {
  type Heading = Extract<Line, { type: 'heading' }>;
  const lists = new Map<string, NewList>();
  const unused: string[] = [];
  let current: NewList | null = null;
  let pending: Heading | null = null;
  let daypart: Daypart | undefined;
  // Whether the next time heading belongs to the current list or starts back at the fallback.
  let holdsTimes = false;
  let lastTask: NewTask | null = null;

  function openList(title: string, kind?: ListKind): NewList {
    const list = lists.get(title.toLowerCase()) ?? { title, tasks: [] };
    if (kind) list.kind = kind;
    lists.set(title.toLowerCase(), list);
    return list;
  }

  for (const line of readLines(text)) {
    if (line.type === 'note') {
      if (lastTask) lastTask.notes = [lastTask.notes, line.text].filter(Boolean).join('\n').slice(0, MAX_TASK_NOTES);
      continue;
    }

    if (line.type === 'heading') {
      if (!line.title) continue;
      if (pending) unused.push(pending.title);
      pending = line;
      daypart = undefined;
      continue;
    }

    if (line.type === 'time') {
      if (pending && !isIntroduction(pending.title)) {
        current = openList(pending.title, pending.kind);
      } else {
        if (pending) unused.push(pending.title);
        if (pending || !holdsTimes || !current) current = openList(fallbackTitle);
      }
      if (line.daily) current.kind = 'routine';
      pending = null;
      holdsTimes = true;
      daypart = line.daypart;
      continue;
    }

    const title = plainText(line.title).slice(0, MAX_TASK_TITLE).trim();
    if (!title) continue;
    if (pending) {
      current = openList(pending.title, pending.kind);
      daypart = pending.daypart;
      holdsTimes = pending.kind === 'routine';
      pending = null;
    }
    current ??= openList(fallbackTitle);
    const part = line.daypart ?? daypart;
    const timed = readLeadingTime(title, part);
    const resolvedPart = part !== undefined && timed.startMin !== undefined
      ? daypartForMinutes(timed.startMin)
      : part;
    lastTask = { ...timed, done: line.done, ...(resolvedPart ? { daypart: resolvedPart } : {}) };
    current.tasks.push(lastTask);
  }
  if (pending) unused.push(pending.title);

  const preview = summarize([...lists.values()], 'text');
  const used = new Set(preview.lists.map((list) => list.title.toLowerCase()));
  return { ...preview, leftOut: [...new Set(unused)].filter((title) => !used.has(title.toLowerCase())) };
}

function summarize(lists: NewList[], format: PastePreview['format']): PastePreview {
  const filled = lists.filter((list) => list.tasks.length);
  return { lists: filled, taskCount: filled.reduce((total, list) => total + list.tasks.length, 0), leftOut: [], format };
}

type Json = Record<string, unknown>;

function asObject(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Json : null;
}

function readJsonTask(value: unknown): NewTask | null {
  const raw = asObject(value);
  if (!raw || typeof raw.title !== 'string' || !raw.title.trim() || raw.deleted === true) return null;
  return {
    title: raw.title.trim().slice(0, MAX_TASK_TITLE),
    done: raw.done === true,
    ...(typeof raw.notes === 'string' && raw.notes.trim() ? { notes: raw.notes.slice(0, MAX_TASK_NOTES) } : {}),
    ...(isPriority(raw.priority) ? { priority: raw.priority } : {}),
    ...(isDaypart(raw.daypart) ? { daypart: raw.daypart } : {}),
    ...(isValidStartMin(raw.startMin) ? { startMin: raw.startMin } : {}),
    ...(isValidDurationMin(raw.durationMin) ? { durationMin: raw.durationMin } : {}),
    ...(isHexColor(raw.color) ? { color: raw.color } : {}),
  };
}

function readJsonList(value: unknown, tasks: unknown): NewList | null {
  const raw = asObject(value);
  if (!raw || typeof raw.title !== 'string' || !raw.title.trim() || raw.deleted === true || !Array.isArray(tasks)) return null;
  return {
    title: raw.title.trim().slice(0, MAX_LIST_TITLE),
    ...(isHexColor(raw.color) ? { color: raw.color } : {}),
    ...(isListKind(raw.kind) ? { kind: raw.kind } : {}),
    tasks: tasks.map(readJsonTask).filter((task): task is NewTask => task !== null),
  };
}

/** Reads `{ lists: [{ title, tasks }] }`, or a saved copy with `sections` and `tasks`. */
export function parseJson(text: string): PastePreview | null {
  if (!/^\s*\{/.test(text)) return null;
  let parsed: Json | null;
  try {
    parsed = asObject(JSON.parse(text));
  } catch {
    return null;
  }
  const source = asObject(parsed?.lists) ?? asObject(parsed?.state) ?? parsed;
  if (!source) return null;

  let lists: Array<NewList | null> = [];
  if (Array.isArray(source.lists)) {
    lists = source.lists.map((item) => readJsonList(item, asObject(item)?.tasks));
  } else if (Array.isArray(source.sections) && Array.isArray(source.tasks)) {
    const { tasks } = source;
    lists = source.sections.map((item) => (
      readJsonList(item, tasks.filter((task) => asObject(task)?.sectionId === asObject(item)?.id))
    ));
  }
  const preview = summarize(lists.filter((list): list is NewList => list !== null), 'json');
  return preview.taskCount ? preview : null;
}

export function parsePaste(text: string, fallbackTitle: string): PastePreview {
  return parseJson(text) ?? parseText(text, fallbackTitle);
}
